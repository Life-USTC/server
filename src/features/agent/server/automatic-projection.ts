import { activityOccurrence } from "@/features/activities/lib/activity";
import { standaloneActivitiesSql } from "@/features/activities/server/activity";
import { Prisma } from "@/generated/prisma/client";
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
import { visibleStatementsSql } from "./items";

type Source = {
  title: string;
  body: string;
  publishedAt?: Date | null;
  sourceId?: string;
};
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
  const official: string[] = [];
  const extracted: string[] = [];
  for (const id of ids) {
    const occurrence = activityOccurrence(id);
    if (occurrence) extracted.push(occurrence);
    else official.push(id);
  }
  const [events, activities] = await Promise.all([
    official.length
      ? tx.youngEvent.findMany({
          where: { youngId: { in: official }, sourceMissing: false },
          select: { youngId: true, startAt: true },
        })
      : [],
    extracted.length
      ? tx.$queryRaw<
          { occurrence: string; startsAt: Date | null }[]
        >(Prisma.sql`
        SELECT occurrence,"startsAt"
        FROM (${standaloneActivitiesSql(Prisma.sql`ci.occurrence=ANY(${extracted}::text[])`)}) a`)
      : [],
  ]);
  const eventStarts = new Map(
    events.map((event) => [event.youngId, event.startAt]),
  );
  const activityStarts = new Map(
    activities.map((item) => [item.occurrence, item.startsAt]),
  );
  return [
    ...official.map((id) => eventStarts.get(id) ?? null),
    ...extracted.map((id) => activityStarts.get(id) ?? null),
  ];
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
  if (!title.includes(subject) || !source.includes(title)) return;
  // Use the quoted old date to validate the reference. A correction may
  // replace the schedule, but only the original publisher can change it.
  const { dates } = sourceDates(proof.when);
  if (
    dates.length !== 1 ||
    !matchesDate(dates[0], prior.startsAt, prior.startDay, article)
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
  for (const group of slots.values()) {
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
    const interval = itemInterval(item);
    const original =
      item.kind === "activity" && !item.youngId && item.related
        ? await verifyStandaloneActivity(tx, item, article, interval)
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
      !groundedInterval(interval, article, item.evidence)
    ) {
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
  const grounded = mergeSameActivitySlots(candidates);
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
