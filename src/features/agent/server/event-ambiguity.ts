import { activityOccurrence } from "@/features/activities/lib/activity";
import { standaloneActivitiesSql } from "@/features/activities/server/activity";
import { Prisma } from "@/generated/prisma/client";
import {
  nextShanghaiMidnightMs,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import type { itemInterval, Statement } from "./analysis";
import { campusNames } from "./search-words";

type Period = ReturnType<typeof itemInterval>;
type Source = { title: string; body: string };
type Evidence = Pick<
  Statement,
  "title" | "evidence" | "locations" | "linkEvidence"
>;

export type EventChoice = Period & {
  title: string;
  locations: string[];
};

export async function eventChoices(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  const official: string[] = [];
  const extracted: string[] = [];
  for (const id of new Set(ids)) {
    const occurrence = activityOccurrence(id);
    if (occurrence) extracted.push(occurrence);
    else official.push(id);
  }
  const [sessions, activities] = await Promise.all([
    official.length
      ? tx.youngEvent.findMany({
          where: { youngId: { in: official } },
          select: {
            youngId: true,
            sourceMissing: true,
            name: true,
            startAt: true,
            endAt: true,
            location: true,
          },
        })
      : [],
    extracted.length
      ? tx.$queryRaw<(EventChoice & { occurrence: string })[]>(Prisma.sql`
        SELECT a.occurrence,a.title,a."startsAt",a."endsAt",
          a."startDay",a."endDay",a.locations
        FROM (${standaloneActivitiesSql(Prisma.sql`ci.occurrence=ANY(${extracted}::text[])`)}) a`)
      : [],
  ]);
  const byId = new Map(sessions.map((row) => [row.youngId, row]));
  const byOccurrence = new Map(activities.map((row) => [row.occurrence, row]));
  const choices: (EventChoice | null)[] = [];
  for (const id of official) {
    const row = byId.get(id);
    // An explicitly withdrawn catalog row can be ruled out. A missing or
    // unreadable row leaves the original search result unresolved.
    if (row?.sourceMissing) continue;
    choices.push(
      row
        ? {
            title: row.name,
            startsAt: row.startAt,
            endsAt: row.endAt,
            startDay: false,
            endDay: false,
            locations: row.location ? [row.location] : [],
          }
        : null,
    );
  }
  for (const occurrence of extracted) {
    choices.push(byOccurrence.get(occurrence) ?? null);
  }
  return choices;
}

function compact(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function trigrams(text: string) {
  const letters = Array.from(text);
  return new Set(
    letters.slice(2).map((_, i) => letters.slice(i, i + 3).join("")),
  );
}

function overlap(left: string, right: string) {
  const a = trigrams(left);
  const b = trigrams(right);
  const size = Math.min(a.size, b.size);
  if (!size) return 0;
  return [...a].filter((term) => b.has(term)).length / size;
}

function periodBounds(period: Period) {
  const { startsAt, endsAt, startDay } = period;
  if (!startsAt) return;
  const exact = startsAt.getTime();
  const start = startDay ? startOfShanghaiDayMs(startsAt) : exact;
  const end =
    endsAt && +endsAt > exact ? +endsAt : nextShanghaiMidnightMs(startsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
  return { start, end, exact: startDay ? null : exact };
}

function venueRelation(item: string[], candidate: string[], quote: string) {
  const grounded = item.filter((place) => {
    const literal = compact(place);
    return literal.length >= 3 && quote.includes(literal);
  });
  const known = candidate.filter((place) => compact(place).length >= 3);
  if (!grounded.length || !known.length) return "unknown";
  let uncertain = false;
  for (const left of grounded) {
    for (const right of known) {
      const sites = campusNames(left);
      const otherSites = campusNames(right);
      if (
        sites.length &&
        otherSites.length &&
        !sites.some((name) => otherSites.includes(name))
      )
        continue;
      const a = compact(left);
      const b = compact(right);
      if (a.includes(b) || b.includes(a) || overlap(a, b) >= 0.6)
        return "compatible";
      if ((sites.length && otherSites.length) || a.length < 5 || b.length < 5)
        uncertain = true;
    }
  }
  return uncertain ? "unknown" : "distinct";
}

// Compare each item separately, since a roundup headline may name another session. Search hits
// can indicate ambiguity, but this check never authorizes an event link.
export function couldShareEvent(
  interval: Period,
  item: Evidence,
  article: Source,
  choice: EventChoice | null,
) {
  if (!choice) return true;
  const sourcePeriod = periodBounds(interval);
  const choicePeriod = periodBounds(choice);
  if (!sourcePeriod || !choicePeriod) return true;
  if (
    sourcePeriod.end <= choicePeriod.start ||
    choicePeriod.end <= sourcePeriod.start
  )
    return false;
  if (!choice.title || !item.evidence || !article.body.includes(item.evidence))
    return true;
  const quote = compact(item.evidence);
  const articleTitle = compact(article.title);
  const proposedTitle = compact(item.title);
  const inQuote = proposedTitle.length >= 6 && quote.includes(proposedTitle);
  const title = proposedTitle || articleTitle;
  const candidate = compact(choice.title);
  if (title.length < 6 || candidate.length < 6) return true;
  if (
    title.includes(candidate) ||
    candidate.includes(title) ||
    quote.includes(candidate)
  )
    return true;
  const subject = compact(item.linkEvidence?.subject ?? "");
  if (
    subject.length >= 2 &&
    (quote.includes(subject) || title.includes(subject)) &&
    candidate.includes(subject)
  )
    return true;

  const topicalOverlap = overlap(title, candidate);
  if (topicalOverlap >= 0.35 || overlap(quote, candidate) >= 0.45) return true;
  const venue = venueRelation(
    item.locations,
    choice.locations,
    quote + articleTitle,
  );
  const sameMinute =
    sourcePeriod.exact !== null &&
    choicePeriod.exact !== null &&
    Math.floor(sourcePeriod.exact / 60_000) ===
      Math.floor(choicePeriod.exact / 60_000);
  if (sameMinute && venue === "compatible") return true;
  if (venue === "distinct") return false;
  // A definite per-item name can separate topics in one article without
  // treating the article headline as proof for each separately listed slot.
  return !(inQuote && topicalOverlap === 0 && !sameMinute);
}
