import type { Prisma } from "@/generated/prisma/client";
import {
  formatShanghaiTimestamp,
  nextShanghaiMidnightMs,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import {
  itemInterval,
  occurrenceId,
  type Proposal,
  type Statement,
} from "./analysis";
import { automaticItems, automaticSummary } from "./automatic-links";
import { quotedSchedule } from "./dated-question";

type Source = { title: string; body: string; publishedAt?: Date | null };
type Item = Prisma.CampusItemCreateManyInput;
type Interval = ReturnType<typeof itemInterval>;
type SkipReason =
  | "ambiguous_event"
  | "missing_schedule"
  | "conflicting_schedule"
  | "unsupported_source"
  | "unverified_change"
  | "duplicate_occurrence";

const dateParts =
  /(?<!\d)(?:(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]|\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}[日号])/gu;
const clockParts = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/gu;
const range = /[–—~～至到-]/u;
// A clock belongs to the date immediately before it, apart from weekdays
// and punctuation. A second clock can continue a range on the same date.
const dateClockGap = /^\s*(?:\([^\n()]{1,15}\))?\s*(?:T|[：:])?\s*$/u;
const rangeGap =
  /^\s*(?:\([^\n()]{1,15}\)\s*)?(?:[–—~～-]+|至|到|to|through|until)\s*$/iu;
const startsLabel =
  /(?:^|[\n。;])\s*([^\n。;:]{0,16}?)(?:开始|起始|开放|生效)(?:日期|时间)?\s*:\s*$/u;
const endsLabel =
  /^\s*(?:\([^\n()]{1,15}\)\s*)?(?:[。;]\s*)?([^\n。;:]{0,16}?)(?:截止|结束|终止|关闭)(?:日期|时间)?\s*:\s*$/u;

type CalendarDay = {
  year?: string;
  month: string;
  day: string;
};

type SourceDate = CalendarDay & { time?: string; from: number; until: number };

function sourceDates(source: string) {
  const text = source.normalize("NFKC");
  const dates = [...text.matchAll(dateParts)];
  const result: SourceDate[] = [];
  let previous: CalendarDay | undefined;
  let previousEnd = 0;
  for (const [index, match] of dates.entries()) {
    const { year, month, day } = quotedSchedule(match[0].replaceAll("-", "/"));
    const short = /^\d{1,2}[日号]$/u.test(match[0]);
    const gap = text.slice(previousEnd, match.index);
    const implied = short && range.test(gap) && !gap.includes("\n");
    const date =
      month && day
        ? { year, month, day }
        : previous && implied
          ? {
              year: previous.year,
              month: previous.month,
              day: match[0].slice(0, -1).padStart(2, "0"),
            }
          : undefined;
    if (!date) continue;
    previous = date;
    const end = match.index + match[0].length;
    previousEnd = end;
    const suffix = text.slice(end, dates[index + 1]?.index);
    const [first, last] = suffix.matchAll(clockParts);
    if (!first || !dateClockGap.test(suffix.slice(0, first.index))) {
      result.push({ ...date, from: match.index, until: end });
      continue;
    }
    result.push({
      ...date,
      time: `${first[1].padStart(2, "0")}:${first[2]}`,
      from: match.index,
      until: end + first.index + first[0].length,
    });
    if (
      last &&
      rangeGap.test(suffix.slice(first.index + first[0].length, last.index))
    )
      result.push({
        ...date,
        time: `${last[1].padStart(2, "0")}:${last[2]}`,
        from: end + last.index,
        until: end + last.index + last[0].length,
      });
  }
  return { text, dates: result };
}

function matchesDate(
  date: SourceDate,
  actual: Date,
  dayOnly: boolean,
  article: Source,
) {
  const time = formatShanghaiTimestamp(actual);
  if (date.month !== time.slice(5, 7) || date.day !== time.slice(8, 10))
    return false;
  const year = time.slice(0, 4);
  if (date.year && date.year !== year) return false;
  if (!date.year) {
    // Resolve a yearless date around publication. A date with no stated year
    // and no reference near publication cannot ground a distant occurrence.
    const declaredYear = /(?<!\d)(\d{4})年/u.exec(article.title)?.[1];
    const nearby =
      article.publishedAt &&
      Math.abs(+actual - +article.publishedAt) < 183 * 86_400_000;
    if (declaredYear ? declaredYear !== year : !nearby) return false;
  }
  return dayOnly
    ? !date.time
    : date.time === time.slice(11, 16) &&
        time.slice(17, 19) === "00" &&
        actual.getUTCMilliseconds() === 0;
}

function groundedInterval(
  interval: Interval,
  article: Source,
  evidence: string,
) {
  const { startsAt, endsAt, startDay, endDay } = interval;
  const last = endsAt && new Date(+endsAt - (endDay ? 1 : 0));
  // The item quote supplies the schedule. Older analyses may quote the
  // affected scope followed immediately by a schedule on the next line.
  const next = article.body.indexOf(evidence) + evidence.length;
  const following = /^[ \t]*\n([^\n]{1,120})/u.exec(article.body.slice(next));
  const quoted = sourceDates(evidence);
  const { dates, text } =
    !quoted.dates.length && following ? sourceDates(following[1]) : quoted;
  const start = startsAt
    ? dates.findIndex((date) => matchesDate(date, startsAt, startDay, article))
    : -1;
  if (startsAt && start < 0) return false;
  if (!last) return true;
  if (start < 0)
    return dates.some((date) => matchesDate(date, last, endDay, article));
  if (endDay && startDay && matchesDate(dates[start], last, true, article))
    return true;
  // Neighboring dates are only an interval if the text connects them
  // or labels them as the boundaries of the same window.
  const end = dates[start + 1];
  if (!end || !matchesDate(end, last, endDay, article)) return false;
  const gap = text.slice(dates[start].until, end.from);
  if (rangeGap.test(gap)) return true;
  const begins = startsLabel.exec(text.slice(0, dates[start].from));
  const finishes = endsLabel.exec(gap);
  return Boolean(begins && finishes && begins[1].trim() === finishes[1].trim());
}

function present(terms: readonly string[], text: string) {
  return [...new Set(terms)].filter(
    (term) => term.length > 1 && text.includes(term),
  );
}

function sourceLocations(locations: string[], text: string) {
  const supported = locations.flatMap((location) => {
    const characters = Array.from(location);
    // Keep the place as written when the proposed location adds a prefix
    // absent from the notice, such as a campus name before a building.
    for (let i = 0; i <= characters.length - 3; i++) {
      const literal = characters.slice(i).join("");
      if (text.includes(literal)) return [literal];
    }
    return text.includes(location) ? [location] : [];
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

async function eventChoiceStarts(tx: Prisma.TransactionClient, ids: string[]) {
  const events = await tx.youngEvent.findMany({
    where: { youngId: { in: ids }, sourceMissing: false },
    select: { youngId: true, startAt: true },
  });
  const starts = new Map(events.map((event) => [event.youngId, event.startAt]));
  return ids.map((id) => starts.get(id) ?? null);
}

function couldShareEventDate(
  { startsAt, endsAt, endDay }: Interval,
  choice: Date | null,
) {
  if (!startsAt || !choice) return true;
  const lastDay =
    endsAt && endDay ? new Date(+endsAt - 1) : (endsAt ?? startsAt);
  return (
    +choice >= startOfShanghaiDayMs(startsAt) &&
    +choice < nextShanghaiMidnightMs(lastDay)
  );
}

export async function automaticProjection(
  tx: Prisma.TransactionClient,
  article: Source,
  draft: Proposal,
  revisionId: string,
) {
  const highlights = present(draft.highlights, article.body);
  const tags = present(draft.tags, `${article.title}\n${article.body}`);
  const summary = automaticSummary(draft.summary, article.body, highlights);
  const linked = new Map(
    (await automaticItems(tx, article, draft)).map((item) => [
      item.position,
      item,
    ]),
  );
  const candidates: Item[] = [];
  const skipped: { position: number; reason: SkipReason }[] = [];
  let choiceStarts: (Date | null)[] | undefined;
  for (const [position, item] of draft.items.entries()) {
    const skip = (reason: SkipReason) => skipped.push({ position, reason });
    const link = linked.get(position);
    if (link) {
      candidates.push({ ...link, revisionId });
      continue;
    }
    if (
      draft.intent === "report" ||
      item.imageId ||
      Array.from(item.evidence).length < 4 ||
      !article.body.includes(item.evidence)
    ) {
      skip("unsupported_source");
      continue;
    }
    if (item.kind === "activity" && item.youngId) {
      skip("ambiguous_event");
      continue;
    }
    // An extracted change must not alter another publication without an
    // independently verified link to the earlier statement.
    if (item.change !== "announcement") {
      skip("unverified_change");
      continue;
    }
    const interval = itemInterval(item);
    if (item.kind === "deadline" ? !interval.endsAt : !interval.startsAt) {
      skip("missing_schedule");
      continue;
    }
    if (!groundedInterval(interval, article, item.evidence)) {
      skip("conflicting_schedule");
      continue;
    }
    if (
      item.kind === "activity" &&
      !item.related &&
      draft.eventChoices?.length
    ) {
      // The tool collects candidates across all activities in the article.
      // Only ruled-out dates can be ignored when creating a standalone item.
      choiceStarts ??= await eventChoiceStarts(tx, draft.eventChoices);
      if (
        choiceStarts.some((choice) => couldShareEventDate(interval, choice))
      ) {
        skip("ambiguous_event");
        continue;
      }
    }
    const facts = supportedText(item, article);
    const occurrence = occurrenceId(
      { ...item, ...facts },
      revisionId,
      position,
    );
    candidates.push({
      revisionId,
      position,
      kind: item.kind,
      change: item.change,
      ...facts,
      ...interval,
      occurrence,
      evidence: item.evidence,
    });
  }
  const occurrences = new Map<string, number>();
  for (const { occurrence } of candidates)
    occurrences.set(occurrence, (occurrences.get(occurrence) ?? 0) + 1);
  const items = candidates.filter(({ occurrence, position }) => {
    if (occurrences.get(occurrence) === 1) return true;
    skipped.push({ position, reason: "duplicate_occurrence" });
    return false;
  });
  return { summary, tags, highlights, items, skipped };
}
