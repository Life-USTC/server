import { standaloneActivitiesSql } from "@/features/activities/server/activity";
import { Prisma } from "@/generated/prisma/client";
import {
  nextShanghaiMidnightMs,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import { coalesceStandaloneActivities } from "./activity-dedup";
import {
  headlineAndVenue,
  isParticipationEvent,
  itemInterval,
  occurrenceId,
  type Proposal,
  type Statement,
} from "./analysis";
import { automaticItems, automaticSummary } from "./automatic-links";
import {
  couldShareEvent,
  type EventChoice,
  eventChoices,
} from "./event-ambiguity";
import { visibleStatementsSql } from "./items";
import { type PosterSource, posterSource } from "./poster-source";
import {
  groundedHeadline,
  groundedInterval,
  groundedTimeReference,
  quotedPrecision,
} from "./schedule-evidence";

type Source = {
  title: string;
  body: string;
  publishedAt?: Date | null;
  sourceId?: string;
  documentId?: string;
  imageIds?: string[];
};
type Item = Prisma.CampusItemCreateManyInput;
type Interval = ReturnType<typeof itemInterval>;
type SkipReason =
  | "ambiguous_event"
  | "notice_only"
  | "missing_schedule"
  | "conflicting_schedule"
  | "unsupported_source"
  | "unverified_change"
  | "duplicate_occurrence";

function present(terms: readonly string[], text: string) {
  return [...new Set(terms)].filter(
    (term) => term.length > 1 && text.includes(term),
  );
}

// A place and its address may be quoted in the opposite order. Only
// recover a single contiguous span made entirely of the supplied fragments,
// with no added words, numbers or other intervening fields.
function locationSpan(location: string, text: string) {
  const parts = location.split(/[\p{P}\s]+/u).filter(Boolean);
  if (parts.length < 2 || parts.some((part) => part.length < 2)) return;
  const spans = parts.map((part) => ({ part, start: text.indexOf(part) }));
  if (
    spans.some(
      ({ part, start }) => start < 0 || start !== text.lastIndexOf(part),
    )
  )
    return;
  if (spans.every((span, i) => i === 0 || span.start > spans[i - 1].start))
    return;
  spans.sort((a, b) => a.start - b.start);
  const last = spans[spans.length - 1];
  const literal = text.slice(spans[0].start, last.start + last.part.length);
  if (
    literal.includes("\n") ||
    literal.length > 80 ||
    normalized(literal) !== normalized(spans.map((s) => s.part).join(""))
  )
    return;
  return literal;
}

function sourceLocations(locations: string[], text: string) {
  const supported = locations.flatMap((location) => {
    if (text.includes(location)) return [location];
    const literalPlace = locationSpan(location, text);
    if (literalPlace) return [literalPlace];
    const characters = Array.from(location);
    // Keep the place as written when the proposed location adds a prefix
    // absent from the notice, such as a campus name before a building.
    for (let i = 0; i <= characters.length - 3; i++) {
      const literal = characters.slice(i).join("");
      if (text.includes(literal)) return [literal];
    }
    return [];
  });
  return [...new Set(supported)];
}

function supportedText(item: Statement, article: Source) {
  const source = `${article.title}\n${article.body}`;
  return {
    title: source.includes(item.title)
      ? item.title
      : article.title.slice(0, 160),
    locations: sourceLocations(
      item.locations,
      `${article.title}\n${item.evidence}`,
    ),
    audiences: present(item.audiences, item.evidence),
    tags: present(item.tags, source),
    action:
      item.action && item.evidence.includes(item.action) ? item.action : null,
  };
}

type PublishedActivity = {
  occurrence: string;
  title: string;
  change: string;
  sourceId: string;
  locations: string[];
  startsAt: Date;
  endsAt: Date | null;
  startDay: boolean;
  endDay: boolean;
};

function normalized(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]+/gu, "");
}

async function verifyStandaloneActivity(
  tx: Prisma.TransactionClient,
  item: Statement,
  article: Source,
  interval: Interval,
  posterOccurrence?: string,
) {
  const { related, linkEvidence: proof } = item;
  if (!related || !proof?.unique || !article.body.includes(proof.when)) return;
  const source = normalized(`${article.title}\n${article.body}`);
  const subject = normalized(proof.subject);
  if (subject.length < 2 || !source.includes(subject)) return;
  const [prior] = await tx.$queryRaw<PublishedActivity[]>(Prisma.sql`
    SELECT i.occurrence,i.title,i.change,i.locations,
      (
        SELECT p."sourceId"
        FROM (${visibleStatementsSql()}) s JOIN "Publication" p ON p.id=s."publicationId"
        WHERE s.occurrence=i.occurrence AND s.kind='activity' AND s.change='announcement'
        ORDER BY s."approvedAt",s."announcedAt",s."revisionId",s.position
        LIMIT 1
      ) AS "sourceId",
      i."startsAt",i."endsAt",i."startDay",i."endDay"
    FROM (${standaloneActivitiesSql(Prisma.sql`ci.occurrence=${related}`)}) i
    WHERE i."startsAt" IS NOT NULL`);
  if (!prior) return;
  const title = normalized(prior.title);
  if (!title.includes(subject)) return;
  // A reprint can have a different headline. In that case require the exact
  // occurrence independently reproduced from the poster, without its link.
  if (!source.includes(title) && posterOccurrence !== related) return;
  // Use the quoted old date to validate the reference. A correction may
  // replace the schedule, but only the original publisher can change it.
  if (
    !groundedTimeReference(proof.when, prior.startsAt, prior.startDay, article)
  )
    return;
  if (item.change === "announcement") {
    if (prior.change !== "announcement" || !interval.startsAt) return;
    if (
      startOfShanghaiDayMs(interval.startsAt) !==
      startOfShanghaiDayMs(prior.startsAt)
    )
      return;
    if (
      !prior.startDay &&
      !interval.startDay &&
      +interval.startsAt !== +prior.startsAt
    )
      return;
    if (interval.endsAt && prior.endsAt && +interval.endsAt !== +prior.endsAt)
      return;
    const places = item.locations.map(normalized).filter(Boolean);
    if (
      prior.locations.length &&
      places.length &&
      !prior.locations.some((place) =>
        places.some((other) => {
          const name = normalized(place);
          return name.includes(other) || other.includes(name);
        }),
      )
    )
      return;
  } else {
    if (
      !article.sourceId ||
      article.sourceId !== prior.sourceId ||
      !normalized(item.evidence).includes(subject)
    )
      return;
    // A changed time is verifiable independently of the model's
    // classification. A cancellation also needs an explicit source phrase.
    if (item.change === "update") {
      const sameSchedule =
        interval.startsAt?.getTime() === prior.startsAt.getTime() &&
        interval.endsAt?.getTime() === prior.endsAt?.getTime();
      if (!interval.startsAt || sameSchedule) return;
    } else if (item.change === "cancelled") {
      const cancelled = item.evidence
        .split(/[，。！？；,!;\n]+/u)
        .some((clause) => {
          const compact = normalized(clause);
          return (
            ["取消", "取消举办", "已取消", "不再举办"].some((suffix) =>
              compact.endsWith(`${title}${suffix}`),
            ) ||
            (/\s(?:is|was|has been)\s+(?:called off|cancell?ed)[.\s]*$/iu.test(
              clause,
            ) &&
              compact.includes(title))
          );
        });
      if (!cancelled) return;
    } else return;
  }
  const day = new Date(startOfShanghaiDayMs(prior.startsAt));
  const competing = await tx.$queryRaw<
    Pick<PublishedActivity, "title" | "startsAt" | "startDay">[]
  >(Prisma.sql`
    SELECT a.title,a."startsAt",a."startDay" FROM (${standaloneActivitiesSql()}) a
    WHERE a.occurrence <> ${related} AND a."startsAt" >= ${day}
      AND a."startsAt" < ${new Date(nextShanghaiMidnightMs(day))}
    LIMIT 501`);
  if (
    competing.length > 500 ||
    competing.some(
      (other) =>
        normalized(other.title).includes(subject) &&
        (prior.startDay ||
          other.startDay ||
          +other.startsAt === +prior.startsAt),
    )
  )
    return;
  return prior;
}

function exactText(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

function activitySlot(item: Item) {
  if (
    item.kind !== "activity" ||
    item.change !== "announcement" ||
    item.youngId ||
    item.occurrence.startsWith("young:") ||
    !(item.startsAt instanceof Date) ||
    item.startDay ||
    !Array.isArray(item.locations) ||
    !item.locations.length
  )
    return;
  return JSON.stringify([
    exactText(item.title),
    item.startsAt,
    item.endsAt,
    item.endDay,
    [...new Set(item.locations.map(exactText))].sort(),
  ]);
}

function mergeSameActivitySlots(candidates: Item[]) {
  const slots = new Map<string, Item[]>();
  for (const item of candidates) {
    const key = activitySlot(item);
    if (!key) continue;
    const group = slots.get(key) ?? [];
    group.push(item);
    slots.set(key, group);
  }
  const removed = new Set<number>();
  const replacements = new Map<number, Item>();
  for (const slot of slots.values()) {
    if (slot.length < 2) continue;
    const posters = slot.filter((item) => item.imageId);
    // A roundup can use its headline on two simultaneous poster sessions.
    // Distinct verified poster subjects must not collapse into that headline.
    if (new Set(posters.map((item) => item.occurrence)).size > 1) continue;
    const text = slot.filter((item) => !item.imageId);
    // Poster audiences and actions are unknown. Do not treat their absence
    // as proof that a more specific, verbatim requirement can be removed.
    if (text.length) {
      for (const poster of posters) removed.add(poster.position);
    }
    const group = text.length ? text : slot;
    if (group.length < 2) continue;
    const scopes = group.map((item) =>
      Array.isArray(item.audiences) ? item.audiences.map(exactText) : [],
    );
    const distinctScopes = scopes.some(
      (scope, i) =>
        scope.length &&
        scopes
          .slice(i + 1)
          .some(
            (another) =>
              another.length &&
              another.every((value) => !scope.includes(value)),
          ),
    );
    if (distinctScopes) continue;
    const unrestricted = scopes.findIndex((scope) => !scope.length);
    const broadest =
      unrestricted >= 0
        ? unrestricted
        : scopes.findIndex((scope) =>
            scopes.every((another) =>
              another.every((value) => scope.includes(value)),
            ),
          );
    if (broadest < 0) continue;
    const selected = group[broadest];
    for (const item of group) {
      if (item !== selected) removed.add(item.position);
    }
    // An action stated for only one mode may impose a narrower requirement.
    const action = group.every((item) => item.action === selected.action)
      ? selected.action
      : null;
    replacements.set(selected.position, { ...selected, action });
  }
  return candidates.flatMap((item) =>
    removed.has(item.position) ? [] : [replacements.get(item.position) ?? item],
  );
}

export async function automaticProjection(
  tx: Prisma.TransactionClient,
  article: Source,
  draft: Proposal,
  revisionId: string,
) {
  if (article.documentId !== draft.documentId)
    throw Error("unverified document");
  const highlights = article.documentId
    ? []
    : present(draft.highlights, article.body);
  const tags = present(draft.tags, `${article.title}\n${article.body}`);
  const summary = automaticSummary(draft.summary, article.body, highlights);
  const preciseItems = draft.items.map(quotedPrecision);
  const posters = new Map<number, PosterSource>();
  if (draft.intent !== "report") {
    for (const [position, item] of preciseItems.entries()) {
      if (!item.imageId) continue;
      const source = posterSource(item, article, draft);
      if (source) posters.set(position, source);
    }
  }
  const linked = new Map(
    (await automaticItems(tx, article, draft, posters)).map((item) => [
      item.position,
      item,
    ]),
  );
  const candidates: Item[] = [];
  const skipped: { position: number; reason: SkipReason }[] = [];
  let choices: (EventChoice | null)[] | undefined;
  for (const [position, proposed] of preciseItems.entries()) {
    const poster = posters.get(position);
    const item = poster?.item ?? proposed;
    const combined =
      !poster && draft.items.length === 1
        ? headlineAndVenue(item, article)
        : undefined;
    const source =
      poster?.article ?? (combined ? { ...article, body: combined } : article);
    const skip = (reason: SkipReason) => skipped.push({ position, reason });
    if (item.kind === "activity" && !isParticipationEvent(item)) {
      skip("notice_only");
      continue;
    }
    const link = linked.get(position);
    if (link) {
      candidates.push({
        ...link,
        revisionId,
        ...(poster && { imageId: poster.imageId }),
      });
      continue;
    }
    if (
      draft.intent === "report" ||
      item.imageId ||
      Array.from(item.evidence).length < 4 ||
      !source.body.includes(item.evidence)
    ) {
      skip("unsupported_source");
      continue;
    }
    if (item.kind === "activity" && item.youngId) {
      skip("ambiguous_event");
      continue;
    }
    const interval = itemInterval(item);
    const facts = supportedText(item, source);
    const observed = occurrenceId(
      {
        ...item,
        ...facts,
        related: null,
        title: poster?.subject ?? facts.title,
      },
      revisionId,
      position,
    );
    const original =
      item.kind === "activity" && !item.youngId && item.related
        ? await verifyStandaloneActivity(
            tx,
            item,
            source,
            interval,
            poster ? observed : undefined,
          )
        : undefined;
    if (!original && (item.related || item.change !== "announcement")) {
      skip(
        item.change === "announcement"
          ? "ambiguous_event"
          : "unverified_change",
      );
      continue;
    }
    const inheritedSchedule =
      original &&
      (item.change === "announcement" || item.change === "cancelled");
    if (
      !inheritedSchedule &&
      (item.kind === "deadline" ? !interval.endsAt : !interval.startsAt)
    ) {
      skip("missing_schedule");
      continue;
    }
    if (
      !inheritedSchedule &&
      (combined
        ? !groundedHeadline(interval, article)
        : !groundedInterval(interval, source, item.evidence, item.kind))
    ) {
      skip("conflicting_schedule");
      continue;
    }
    if (
      item.kind === "activity" &&
      !item.related &&
      draft.eventChoices?.length
    ) {
      choices ??= await eventChoices(tx, draft.eventChoices);
      if (
        choices.some((choice) =>
          couldShareEvent(interval, item, source, choice),
        )
      ) {
        skip("ambiguous_event");
        continue;
      }
    }
    candidates.push({
      revisionId,
      position,
      kind: item.kind,
      change: item.change,
      ...facts,
      ...interval,
      occurrence: item.related ?? observed,
      evidence: item.evidence,
      ...(poster && { imageId: poster.imageId }),
      ...(original && {
        title: original.title,
        ...(item.change === "announcement" && {
          locations: original.locations,
        }),
        ...(inheritedSchedule && {
          startsAt: original.startsAt,
          endsAt: original.endsAt,
          startDay: original.startDay,
          endDay: original.endDay,
        }),
      }),
    });
  }
  const grounded = await coalesceStandaloneActivities(
    tx,
    mergeSameActivitySlots(candidates),
    article,
    new Set(draft.items.flatMap(({ related }, i) => (related ? [i] : []))),
  );
  const occurrences = new Map<string, number>();
  for (const { occurrence } of grounded)
    occurrences.set(occurrence, (occurrences.get(occurrence) ?? 0) + 1);
  const items = grounded.filter(({ occurrence, position }) => {
    if (occurrences.get(occurrence) === 1) return true;
    skipped.push({ position, reason: "duplicate_occurrence" });
    return false;
  });
  return { summary, tags, highlights, items, skipped };
}
