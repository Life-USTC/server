import { publicSearchTerms } from "@/features/search/lib/public-search";
import { Prisma } from "@/generated/prisma/client";
import { parseDateInput } from "@/lib/time/parse-date-input";
import {
  formatShanghaiTimestamp,
  nextShanghaiMidnightMs,
} from "@/lib/time/shanghai-format";
import { agentSearchEmbeddingVersion } from "./search-index";
import { agentNeighbors } from "./search-vectors";
import { campusNames, searchWords } from "./search-words";

type EventSearchInput = { date?: string; time?: string; keyword?: string };
type EventRow = {
  youngId: string;
  name: string;
  startAt: Date | null;
  endAt: Date | null;
  location: string | null;
  organizer: string | null;
  applyEndAt: Date | null;
  active: boolean;
  exactTime: boolean;
  lexical: number;
};

const resultWindow = 7;
const lexicalWindow = 24;
const minVectorScore = 0.6;
const minUndatedVectorScore = 0.64;

const eventFields = Prisma.sql`
  e."youngId",e.name,e."startAt",e."endAt",e.location,e."applyEndAt",
  coalesce(o.name,e.organizer,e.department) AS organizer,e."isActive" AS active`;
const eventSource = Prisma.sql`
  FROM "YoungEvent" e
  LEFT JOIN "YoungEventOrganizationMember" m ON m."eventId"=e.id AND m.role='organizing_unit'
  LEFT JOIN "YoungOrganization" o ON o."sourceId"=m."organizationSourceId"`;
const title = Prisma.sql`lower(normalize(e.name,NFKC))`;
const organizer = Prisma.sql`lower(normalize(coalesce(o.name,e.organizer,e.department,''),NFKC))`;
const location = Prisma.sql`lower(normalize(coalesce(e.location,''),NFKC))`;

function contains(field: Prisma.Sql, word: string) {
  return Prisma.sql`strpos(${field},${word})>0`;
}

function allWords(groups: string[][], fields: Prisma.Sql[]) {
  return Prisma.join(
    groups.map((group) => {
      const predicates = group.flatMap((word) =>
        fields.map((field) => contains(field, word)),
      );
      return Prisma.sql`(${Prisma.join(predicates, " OR ")})`;
    }),
    " AND ",
  );
}

function lexicalScore(phrase: string, words: string[]) {
  if (!phrase) return Prisma.sql`0`;
  const groups = (words.length ? words : [phrase]).map((word) => [
    word,
    ...(publicSearchTerms(word)[0]?.aliases ?? []).map((alias) =>
      alias.toLowerCase(),
    ),
  ]);
  const entered = publicSearchTerms(phrase);
  if (entered.length === 1 && entered[0].aliases.length) {
    const names = [
      phrase,
      ...entered[0].aliases.map((alias) => alias.toLowerCase()),
    ];
    groups.splice(0, groups.length, names);
  }
  return Prisma.sql`CASE
    WHEN ${title}=${phrase} THEN 4
    WHEN ${contains(title, phrase)} THEN 3
    WHEN ${allWords(groups, [title])} THEN 2
    WHEN ${allWords(groups, [title, location, organizer])} THEN 1
    ELSE 0 END`;
}

function eventScope(date?: string, time?: string) {
  if (!date)
    return {
      eligible: Prisma.sql`NOT e."sourceMissing"`,
      exactTime: Prisma.sql`false`,
    };
  const day = parseDateInput(`${date}T00:00`);
  const minute = time && parseDateInput(`${date}T${time}`);
  if (!day || (time && !minute)) throw new RangeError("Invalid event date");
  const nextDay = new Date(nextShanghaiMidnightMs(day));
  return {
    eligible: Prisma.sql`NOT e."sourceMissing"
      AND e."startAt">=${day.toISOString()}::timestamp
      AND e."startAt"<${nextDay.toISOString()}::timestamp`,
    exactTime: minute
      ? Prisma.sql`coalesce(e."startAt">=${minute.toISOString()}::timestamp
          AND e."startAt"<${minute.toISOString()}::timestamp+interval '1 minute',false)`
      : Prisma.sql`false`,
  };
}

function timestamp(d: Date | null) {
  return d ? formatShanghaiTimestamp(d) : null;
}

function combinedScore(row: EventRow, similarity?: number) {
  // Keep chronological order among equally literal titles. A small
  // cosine difference should not bury upcoming sessions of a popular topic.
  if (row.lexical >= 3) return row.lexical;
  const semantic = Math.min(0.99, Math.max(0, ((similarity ?? 0) - 0.5) * 3));
  return row.lexical + semantic;
}

export async function searchEvents(
  db: Prisma.TransactionClient,
  { date, time, keyword }: EventSearchInput,
) {
  const phrase = keyword?.normalize("NFKC").trim().toLowerCase() ?? "";
  if (!date && !phrase) return [];
  const { eligible: scope, exactTime } = eventScope(date, time);
  const campuses = campusNames(phrase);
  const eligible = campuses.length
    ? Prisma.sql`${scope} AND ${allWords([campuses], [title, location])}`
    : scope;
  const words = searchWords(phrase);
  const lexical = lexicalScore(phrase, words);
  const anchors = words.filter((word) => word.length >= 2);
  const chronology = date
    ? Prisma.sql`"startAt" ASC`
    : Prisma.sql`active DESC,"startAt" DESC NULLS LAST`;
  const semanticCandidates = async () => {
    const scores = new Map<string, number>();
    const threshold = date ? minVectorScore : minUndatedVectorScore;
    if (!phrase) return { rows: [], scores };
    const nearest = await agentNeighbors("event", phrase);
    const proposed = new Map(
      nearest
        .filter(({ score }) => Number.isFinite(score) && score > 0.5)
        .map(({ id, score }) => [id, score]),
    );
    if (!proposed.size) return { rows: [], scores };

    // A stale index row may still be queryable during the next backfill.
    // Hydrate and verify its checkpoint before using its cosine score.
    const current = await db.$queryRaw<
      (EventRow & { eligible: boolean })[]
    >(Prisma.sql`
        SELECT ${eventFields},${exactTime} AS "exactTime",${lexical} AS lexical,(${eligible}) AS eligible
        ${eventSource}
        WHERE e."youngId"=ANY(${[...proposed.keys()]}::text[]) AND NOT e."sourceMissing"
          AND e."searchEmbeddingVersion"=${agentSearchEmbeddingVersion}`);
    // A date can exclude the strongest match. Do not turn the tail of the
    // neighborhood into a high-confidence result just because it survived.
    const floor =
      0.9 *
      Math.max(0, ...current.map((row) => proposed.get(row.youngId) ?? 0));
    const rows = current.filter((row) => {
      if (!row.eligible) return false;
      const score = proposed.get(row.youngId);
      if (score === undefined) return false;
      scores.set(row.youngId, score);
      if (row.lexical > 0) return true;
      if (score < floor) return false;
      if (score >= threshold) return true;
      // Weaker neighbors need independent support from the event title.
      const name = row.name.normalize("NFKC").toLowerCase();
      return score >= 0.55 && anchors.some((word) => name.includes(word));
    });
    return { rows, scores };
  };
  const keywords = db.$queryRaw<EventRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT ${eventFields},${exactTime} AS "exactTime",${lexical} AS lexical
        ${eventSource}
        WHERE ${eligible}
      ) candidates
      WHERE ${phrase ? Prisma.sql`lexical>0` : Prisma.sql`true`}
      ORDER BY "exactTime" DESC,lexical DESC,${chronology},"youngId"
      LIMIT ${phrase ? lexicalWindow : resultWindow}`);
  // A bounded day lookup is cheap. An exact title on that day already
  // identifies every literal showing, including competing sessions.
  const literalDay = date ? await keywords : undefined;
  const exactDayMatch = literalDay?.some(
    (row) => row.lexical === 4 && (!time || row.exactTime),
  );
  const [literal, semantic] = await Promise.all([
    literalDay ?? keywords,
    exactDayMatch
      ? { rows: [], scores: new Map<string, number>() }
      : semanticCandidates(),
  ]);
  const { scores } = semantic;
  const candidates = [
    ...new Map(
      [...semantic.rows, ...literal].map((row) => [row.youngId, row]),
    ).values(),
  ];
  candidates.sort((a, b) => {
    const relevance =
      combinedScore(b, scores.get(b.youngId)) -
      combinedScore(a, scores.get(a.youngId));
    const chronological = date
      ? +(a.startAt ?? 0) - +(b.startAt ?? 0)
      : Number(b.active) - Number(a.active) ||
        +(b.startAt ?? -Infinity) - +(a.startAt ?? -Infinity);
    return (
      Number(b.exactTime) - Number(a.exactTime) ||
      relevance ||
      chronological ||
      a.youngId.localeCompare(b.youngId)
    );
  });
  return candidates.slice(0, resultWindow).map((row) => ({
    youngId: row.youngId,
    name: row.name,
    startAt: timestamp(row.startAt),
    endAt: timestamp(row.endAt),
    applyEndAt: timestamp(row.applyEndAt),
    location: row.location?.slice(0, 160) ?? null,
    organizer: row.organizer?.slice(0, 160) ?? null,
  }));
}
