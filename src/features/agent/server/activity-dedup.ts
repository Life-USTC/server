import { Prisma } from "@/generated/prisma/client";
import { currentItemsSql, visibleStatementsSql } from "./items";

type Item = Prisma.CampusItemCreateManyInput;
type Article = { title: string; body: string | null };
export type ActivitySource = { item: Item; article: Article };
export type ExistingActivitySource = ActivitySource & {
  publicationId: string;
  approvedAt: Date;
};

const maxCandidateStatements = 200;
const maxCompatibleStatements = 24;

function compact(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value : [];
}

function terms(value: unknown) {
  return [...new Set(list(value).map(compact).filter(Boolean))].sort();
}

function sameTerms(a: string[], b: string[]) {
  return a.length === b.length && a.every((word, i) => word === b[i]);
}

function instant(value: Item["startsAt"]) {
  return value instanceof Date && Number.isFinite(+value) ? +value : null;
}

function eligible(item: Item) {
  return (
    item.kind === "activity" &&
    item.change === "announcement" &&
    !item.youngId &&
    !item.occurrence.startsWith("young:") &&
    !item.startDay &&
    instant(item.startsAt) !== null &&
    terms(item.locations).some((venue) => venue.length >= 4)
  );
}

function titleSupported({ item, article }: ActivitySource) {
  const title = compact(item.title);
  return [article.title, item.evidence, article.body ?? ""].some((text) =>
    compact(text).includes(title),
  );
}

function framedTitle(longer: string, subject: string) {
  const segments = longer
    .normalize("NFKC")
    .split(/[|:—–]/u)
    .map(compact);
  return (
    segments.length === 2 &&
    segments.some((part) => part === subject) &&
    segments.some(
      (part) =>
        part.length > 0 && part.length <= Math.min(8, subject.length / 3),
    )
  );
}

function compatibleVenue(a: string[], b: string[]) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return (
    short.some((venue) => venue.length >= 4) &&
    short.every((venue) => long.includes(venue))
  );
}

// Explicitly labeled values can disprove a match, even when the headline
// happens to be identical. Avoid inferring unnamed roles from free prose.
function declaredFields({ article, item }: ActivitySource) {
  const fields = new Map<string, Set<string>>();
  const body = article.body ?? "";
  const at = body.indexOf(item.evidence);
  const surrounding =
    at < 0
      ? body.slice(0, 1200)
      : body.slice(Math.max(0, at - 320), at + item.evidence.length + 320);
  const venues = terms(item.locations);
  for (const line of `${surrounding}\n${item.evidence}`
    .normalize("NFKC")
    .split("\n")) {
    if (
      /^\s*\d/u.test(line) ||
      [item.title, article.title].some(
        (title) => compact(title) === compact(line),
      )
    )
      continue;
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const heading = compact(line.slice(0, colon));
    const content = line.slice(colon + 1).trim();
    const value = compact(content);
    if (
      heading.length > 20 ||
      !/\p{L}/u.test(heading) ||
      !value ||
      /^\d/u.test(content) ||
      content.includes("://") ||
      venues.some((venue) => value.includes(venue))
    )
      continue;
    const entries = fields.get(heading) ?? new Set<string>();
    entries.add(value);
    fields.set(heading, entries);
  }
  return fields;
}

function comparableValue(a: string, b: string) {
  return (
    a === b ||
    (a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a)))
  );
}

function independentProse({ article, item }: ActivitySource) {
  const headline = compact(article.title);
  const title = compact(item.title);
  return compact(
    (article.body ?? "")
      .normalize("NFKC")
      .split("\n")
      .filter((line) => {
        const colon = line.indexOf(":");
        const text = compact(line);
        return (colon < 0 || colon > 20) && text !== headline && text !== title;
      })
      .join("\n"),
  );
}

function declarationsAgree(a: ActivitySource, b: ActivitySource) {
  const aProse = independentProse(a);
  const bProse = independentProse(b);
  if (aProse && bProse && !aProse.includes(bProse) && !bProse.includes(aProse))
    return false;
  const left = declaredFields(a);
  const right = declaredFields(b);
  for (const [label, values] of left) {
    const other = right.get(label);
    if (
      other &&
      (![...values].every((value) =>
        [...other].some((v) => comparableValue(value, v)),
      ) ||
        ![...other].every((value) =>
          [...values].some((v) => comparableValue(value, v)),
        ))
    )
      return false;
  }
  if (!left.size || !right.size) return true;
  // If both sources supply further labeled facts but use different labels,
  // require at least one substantial value that can be corroborated.
  return [...left.values()].some((values) =>
    [...right.values()].some((other) =>
      [...values].some((value) =>
        [...other].some((v) => comparableValue(value, v)),
      ),
    ),
  );
}

export function sameStandaloneActivity(a: ActivitySource, b: ActivitySource) {
  if (!eligible(a.item) || !eligible(b.item)) return false;
  if (instant(a.item.startsAt) !== instant(b.item.startsAt)) return false;
  const aEnd = instant(a.item.endsAt);
  const bEnd = instant(b.item.endsAt);
  if (
    aEnd !== null &&
    bEnd !== null &&
    (aEnd !== bEnd || !!a.item.endDay !== !!b.item.endDay)
  )
    return false;
  if (!compatibleVenue(terms(a.item.locations), terms(b.item.locations)))
    return false;
  if (!sameTerms(terms(a.item.audiences), terms(b.item.audiences)))
    return false;

  const left = compact(a.item.title);
  const right = compact(b.item.title);
  if (!left || !right || !titleSupported(a) || !titleSupported(b)) return false;
  if (left === right) {
    const sameImage = a.item.imageId && a.item.imageId === b.item.imageId;
    const body = compact(a.article.body ?? "");
    const sameArticleText =
      body.length >= 80 && body === compact(b.article.body ?? "");
    if (left.length < 12 && !sameImage && !sameArticleText) return false;
  } else if (
    left.length < 12 ||
    right.length < 12 ||
    (!framedTitle(a.item.title, right) && !framedTitle(b.item.title, left))
  )
    return false;
  return declarationsAgree(a, b);
}

type Occurrence = {
  id: string;
  sources: ExistingActivitySource[];
};

function stableSources(occurrence: Occurrence) {
  return new Set(occurrence.sources.map((source) => source.publicationId)).size;
}

function firstApproval(occurrence: Occurrence) {
  return Math.min(...occurrence.sources.map((source) => +source.approvedAt));
}

export function coalesceVerifiedOccurrences(
  candidates: Item[],
  article: Article,
  existing: ExistingActivitySource[],
  explicitRelatedPositions: ReadonlySet<number>,
): Item[] {
  const byId = new Map<string, Occurrence>();
  for (const source of existing) {
    const id = source.item.occurrence;
    const occurrence = byId.get(id) ?? { id, sources: [] };
    occurrence.sources.push(source);
    byId.set(id, occurrence);
  }
  const resolved = candidates.map((item) => {
    if (!eligible(item) || explicitRelatedPositions.has(item.position))
      return item;
    const incoming = { item, article };
    const related = [...byId.values()].filter(({ sources }) =>
      sources.some((source) => sameStandaloneActivity(incoming, source)),
    );
    if (!related.length) return item;
    const all = related.flatMap(({ sources }) => sources);
    if (
      all.length > maxCompatibleStatements ||
      all.some((source) => !sameStandaloneActivity(incoming, source))
    )
      return item;
    // A strong incoming title must not be a bridge between incompatible
    // claims from existing sources.
    if (
      all.some((source, i) =>
        all
          .slice(i + 1)
          .some((other) => !sameStandaloneActivity(source, other)),
      )
    )
      return item;
    related.sort(
      (a, b) =>
        stableSources(b) - stableSources(a) ||
        firstApproval(a) - firstApproval(b) ||
        a.id.localeCompare(b.id),
    );
    return { ...item, occurrence: related[0].id };
  });
  const counts = new Map<string, number>();
  for (const { occurrence } of resolved)
    counts.set(occurrence, (counts.get(occurrence) ?? 0) + 1);
  return resolved.map((item, i) =>
    counts.get(item.occurrence) === 1 ? item : candidates[i],
  );
}

type Row = {
  revisionId: string;
  position: number;
  occurrence: string;
  kind: string;
  change: string;
  title: string;
  evidence: string;
  imageId: string | null;
  startsAt: Date;
  endsAt: Date | null;
  startDay: boolean;
  endDay: boolean;
  locations: string[];
  audiences: string[];
  publicationId: string;
  approvedAt: Date;
  articleTitle: string;
  articleBody: string | null;
  overflow: boolean;
};

export async function coalesceStandaloneActivities(
  tx: Prisma.TransactionClient,
  candidates: Item[],
  article: Article,
  explicitRelatedPositions: ReadonlySet<number>,
) {
  const starts = [
    ...new Set(
      candidates.flatMap((item) => {
        const time = instant(item.startsAt);
        return time !== null &&
          eligible(item) &&
          !explicitRelatedPositions.has(item.position)
          ? [new Date(time).toISOString()]
          : [];
      }),
    ),
  ].sort();
  if (!starts.length) return candidates;

  // Acquire these in chronological order within the publishing transaction.
  // A new alias waits for a competing publish with the same exact start.
  await tx.$queryRaw(Prisma.sql`
    SELECT pg_advisory_xact_lock(hashtextextended(slot, 0))::text
    FROM unnest(${starts.map((start) => `life-ustc-activity:${start}`)}::text[])
      WITH ORDINALITY AS start_slots(slot, n)
    ORDER BY n`);
  const latest = currentItemsSql(
    Prisma.sql`ci.occurrence IN (SELECT occurrence FROM possible)`,
  );
  const existing = await tx.$queryRaw<Row[]>(Prisma.sql`
    WITH possible AS MATERIALIZED (
      SELECT i."revisionId",i.position,i.occurrence,i.kind,i.change,i.title,i.evidence,i."imageId",
        i."startsAt",i."endsAt",i."startDay",i."endDay",i.locations,i.audiences,i."publicationId",i."approvedAt"
      FROM (${visibleStatementsSql()}) i
      WHERE i.kind='activity' AND i.change='announcement' AND i."youngId" IS NULL
        AND i.occurrence NOT LIKE 'young:%' AND NOT i."startDay"
        AND i."startsAt"=ANY(${starts}::timestamp[])
      LIMIT ${maxCandidateStatements + 1}
    )
    SELECT i.*,p.title AS "articleTitle",left(cr."bodyText",16000) AS "articleBody",
      (SELECT count(*)> ${maxCandidateStatements} FROM possible) AS overflow
    FROM possible i
    JOIN (${latest}) tail USING (occurrence)
    JOIN "Publication" p ON p.id=i."publicationId"
    JOIN "PublicationRevision" cr ON cr.id=i."revisionId"
    WHERE tail.change='announcement' AND tail."youngId" IS NULL
      AND tail."startsAt"=i."startsAt" AND NOT tail."startDay"`);
  if (existing.some((row) => row.overflow)) return candidates;
  return coalesceVerifiedOccurrences(
    candidates,
    article,
    existing.map(
      ({
        publicationId,
        approvedAt,
        articleTitle,
        articleBody,
        overflow: _,
        ...item
      }) => ({
        item,
        article: { title: articleTitle, body: articleBody },
        publicationId,
        approvedAt,
      }),
    ),
    explicitRelatedPositions,
  );
}
