import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import type { itemInterval, Statement } from "./analysis";

type Article = { title: string; body: string; publishedAt?: Date | null };
type Interval = ReturnType<typeof itemInterval>;
type Kind = Statement["kind"];
type Role = "activity" | "deadline";
type Day = { year?: number; month: number; day: number };
type Point = Day & {
  from: number;
  until: number;
  clock?: string;
  role?: Role;
  continuation?: boolean;
};

const calendarDate =
  /(?<![\d./])(?:(?:(?<year>\d{4})[ \t]*年[ \t]*)?(?<month>\d{1,2})[ \t]*月[ \t]*(?<day>\d{1,2})(?:[ \t]*[日号]|(?=[ \t]*[–—~～至到-][ \t]*\d{1,2}[ \t]*[日号]))|(?<isoYear>\d{4})(?<separator>[./-])(?<isoMonth>\d{1,2})\k<separator>(?<isoDay>\d{1,2})(?!\d|[./]\d)|(?<!:)(?<numericMonth>\d{1,2})[./-](?<numericDay>\d{1,2})(?![\d-]|[./]\d|[ \t]*:)|(?<shortDay>\d{1,2})[ \t]*[日号])/gu;
const weekday = String.raw`(?:(?:上|本|下|这)?(?:星期|礼拜|周)[一二三四五六日天]|(?:Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:rs?(?:day)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)(?![a-z])\.?)`;
const clockPrefix = new RegExp(
  String.raw`^[ \t,/]*(?:\(${weekday}\)|${weekday})?[ \t,/]*(?:(?:(?<iso>T)(?![a-z])|:)[ \t]*)?`,
  "iu",
);
const clockHead =
  /(?<![\d:])(?:(?:凌晨|早上|上午|中午|下午|傍晚|晚上)[ \t]*)?\d{1,2}[ \t]*[:点點时時]/gu;
const clockAtStart = new RegExp(`^${clockHead.source}`, "u");
const clockToken =
  /^(?:(?<period>凌晨|早上|上午|中午|下午|傍晚|晚上)[ \t]*)?(?<hour>\d{1,2})[ \t]*(?::[ \t]*(?<minute>\d{2})(?:[ \t]*:[ \t]*(?<second>\d{2}))?(?![\d:])|[点點时時][ \t]*(?:(?<half>半)|(?<unitMinute>\d{1,2})[ \t]*分|整|[钟鐘])?(?![ \t]*[\d分半]))(?:[ \t]*(?<meridiem>[ap]\.?m\.?)(?![a-z0-9]))?/iu;
const rangePrefix = /^[ \t]*(?:[–—~～-]+|至|到|to\b|through\b|until\b)[ \t]*/iu;
const rangeConnector =
  /^(?:\([^)\n]{1,15}\)\s*)?(?:[–—~～-]+|至|到|to|through|until)$/iu;
const startsLabel =
  /(?:^|[\n。;])\s*([^\n。;:]{0,16}?)(?:开始|起始|开放|生效)(?:日期|时间)?\s*:\s*$/u;
const endsLabel =
  /^\s*(?:\([^\n()]{1,15}\)\s*)?(?:[。;]\s*)?([^\n。;:]{0,16}?)(?:截止|结束|终止|关闭)(?:日期|时间)?\s*:\s*$/u;
const deadlineLabel =
  /(?:截止(?:时间|日期)?|截至|最迟|不晚于|(?:报名|申请|提交)(?:时间|日期|时段|窗口)(?:为|自|从)?|\b(?:(?:registration|application|submission)[ \t]+(?:time|period|window)|deadline|due by|no later than|before|by)(?:[ \t]+is)?)[ \t]*:?[ \t]*$/iu;
const deadlineTail =
  /^[ \t]*(?:截止|以前|之前|前(?![往后方面来期夕])|\bdeadline\b)/iu;
const activityLabel =
  /(?:(?:活动|举行|举办)(?:时间|日期|时段)|\bevent[ \t]+(?:time|date|schedule))[ \t]*(?:为|是|于)?[ \t]*:?[ \t]*$/iu;
const activityTail =
  /^[ \t]*(?:(?:起|正式)?(?:举行|举办)|(?:starts?|begins?)[ \t]+at\b)/iu;

type Clock = {
  hour: number;
  minute: number;
  second: number;
  period?: string;
  until: number;
};

function readClock(
  text: string,
  from: number,
  isoTime = false,
): Clock | null | undefined {
  const tail = text.slice(from);
  const match = clockToken.exec(tail);
  // An unrecognized clock must not be treated like an omitted clock.
  if (!match?.groups)
    return isoTime || clockAtStart.test(tail) ? null : undefined;
  const { hour, minute, second, half, unitMinute, period, meridiem } =
    match.groups;
  const minuteValue = Number(minute ?? unitMinute ?? (half ? 30 : 0));
  if (Number(hour) > 23 || minuteValue > 59 || Number(second ?? 0) > 59)
    return null;
  let until = from + match[0].length;
  const zone = text.slice(until);
  const shanghai = /^[ \t]*\+08:?00(?!\d)/u.exec(zone);
  // The catalog uses Shanghai time. A foreign timezone must be converted
  // explicitly in the evidence, not inferred from a naked clock value.
  if (
    (period && meridiem) ||
    /^\.\d/u.test(zone) ||
    (!shanghai &&
      (/^[ \t]*(?:Z\b|(?:UTC|GMT|[ECMP][SD]T)\b|\+\d{2}:?\d{2})/iu.test(zone) ||
        (isoTime && /^-\d{2}:?\d{2}\b/u.test(zone))))
  )
    return null;
  if (shanghai) until += shanghai[0].length;
  return {
    hour: Number(hour),
    minute: minuteValue,
    second: Number(second ?? 0),
    period: period || meridiem?.[0].toLowerCase(),
    until,
  };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function wallClock(clock: Clock, inherited?: string) {
  let hour = clock.hour;
  const period = clock.period ?? inherited;
  if (period === "a" || period === "p") {
    // Explicit AM/PM uses a 12-hour clock. A neighboring unmarked 24-hour
    // clock can stand on its own (e.g. 2pm–16:00).
    if (clock.period && (hour < 1 || hour > 12)) return;
    if (hour >= 1 && hour <= 12) hour = (hour % 12) + (period === "p" ? 12 : 0);
  } else if (period && ["下午", "晚上", "傍晚", "中午"].includes(period)) {
    if (hour > 0 && hour < (period === "中午" ? 6 : 12)) hour += 12;
  } else if (period === "上午" || period === "早上" || period === "凌晨") {
    if (clock.period && hour > 12) return;
  }
  return `${pad(hour)}:${pad(clock.minute)}:${pad(clock.second)}`;
}

function boundaryRole(text: string, from: number, until: number) {
  const prefix =
    text
      .slice(Math.max(0, from - 64), from)
      .split(/[\n。;！？!?]/u)
      .at(-1) ?? "";
  const suffix = text.slice(until, until + 48);
  if (deadlineLabel.test(prefix) || deadlineTail.test(suffix))
    return "deadline";
  if (activityLabel.test(prefix) || activityTail.test(suffix))
    return "activity";
}

function directRange(text: string) {
  return rangeConnector.test(text.trim());
}

function readPoints(text: string, before = "", after = "") {
  const matches = [...text.matchAll(calendarDate)];
  const points: Point[] = [];
  let invalid = false;
  for (const [index, match] of matches.entries()) {
    const {
      year,
      month,
      day,
      isoYear,
      isoMonth,
      isoDay,
      shortDay,
      numericMonth,
      numericDay,
    } = match.groups ?? {};
    const from = match.index;
    const dateEnd = from + match[0].length;
    const previous = points.at(-1);
    const separator = previous ? text.slice(previous.until, from).trim() : "";
    const continuation = directRange(separator);
    // An enumerated list shares its label, but never implies a range.
    const sharesRole =
      continuation || [",", "、", "和", "及", "或"].includes(separator);
    if (shortDay && (!previous || !continuation)) continue;
    const declaredYear = year || isoYear;
    const date = {
      year: declaredYear ? Number(declaredYear) : undefined,
      month: Number(month || isoMonth || numericMonth || previous?.month),
      day: Number(day || isoDay || numericDay || shortDay),
    };
    if (shortDay && previous && date.day < previous.day) {
      // Without another month, a descending day number does not say when
      // the range ends. It cannot be read as the same month next year.
      invalid = true;
      continue;
    }
    if (date.month < 1 || date.month > 12 || date.day < 1 || date.day > 31)
      continue;
    const suffix = text.slice(dateEnd, matches[index + 1]?.index);
    const prefix = clockPrefix.exec(suffix);
    const first = readClock(
      suffix,
      prefix?.[0].length ?? 0,
      Boolean(prefix?.groups?.iso),
    );
    if (first === null) {
      invalid = true;
      continue;
    }
    if (after && index === matches.length - 1) {
      const continued = suffix + after;
      const fullPrefix = clockPrefix.exec(continued);
      const fullClock = readClock(
        continued,
        fullPrefix?.[0].length ?? 0,
        Boolean(fullPrefix?.groups?.iso),
      );
      // A quote that stops in the middle of a timestamp cannot establish
      // a different, less precise time than the surrounding source.
      if (
        fullClock === null ||
        (fullClock && fullClock.until > suffix.length)
      ) {
        invalid = true;
        continue;
      }
    }
    const remaining = first ? suffix.slice(first.until) : "";
    const connector = rangePrefix.exec(remaining);
    const last =
      first && connector
        ? readClock(suffix, first.until + connector[0].length)
        : undefined;
    if (first && connector && after && index === matches.length - 1) {
      const fullLast = readClock(
        suffix + after,
        first.until + connector[0].length,
      );
      if (fullLast === null || (fullLast && fullLast.until > suffix.length)) {
        invalid = true;
        continue;
      }
    }
    const firstTime = first ? wallClock(first, last?.period) : undefined;
    const lastTime = last ? wallClock(last, first?.period) : undefined;
    if (last === null || (first && !firstTime) || (last && !lastTime)) {
      invalid = true;
      continue;
    }
    // Require an attached clock before taking 11/8 (or 11.8) as a date.
    // Those strings are also ordinary fractions or decimal values.
    if (numericMonth && !firstTime) continue;
    const until = dateEnd + (first?.until ?? 0);
    const role =
      boundaryRole(
        before + text + after,
        before.length + from,
        before.length + (last ? dateEnd + last.until : until),
      ) ?? (sharesRole ? previous?.role : undefined);
    points.push({ ...date, from, until, clock: firstTime, role, continuation });
    if (first && last && connector) {
      points.push({
        ...date,
        from: dateEnd + first.until + connector[0].length,
        until: dateEnd + last.until,
        clock: lastTime,
        role,
        continuation: true,
      });
    }
  }
  return { points, invalid };
}

function sameTime(
  point: Point,
  actual: Date,
  dayOnly: boolean,
  article: Article,
  expectedYear?: number,
) {
  const timestamp = formatShanghaiTimestamp(actual);
  if (
    point.month !== Number(timestamp.slice(5, 7)) ||
    point.day !== Number(timestamp.slice(8, 10))
  )
    return false;
  const year = point.year ?? expectedYear;
  if (year !== undefined) {
    if (year !== Number(timestamp.slice(0, 4))) return false;
  } else if (
    !article.publishedAt ||
    Math.abs(+actual - +article.publishedAt) >= 183 * 86_400_000
  ) {
    // A title often contains the cohort or admissions year. It cannot
    // establish the year of a date written without one.
    return false;
  }
  return dayOnly
    ? point.clock === undefined
    : point.clock === timestamp.slice(11, 19) &&
        actual.getUTCMilliseconds() === 0;
}

function earlierMonthDay(a: Day, b: Day) {
  return a.month < b.month || (a.month === b.month && a.day < b.day);
}

function compatibleRole(point: Point, kind: Kind) {
  return kind === "service_change" || !point.role || point.role === kind;
}

function boundTogether(start: Point, end: Point, text: string) {
  if (end.continuation) return true;
  const begins = startsLabel.exec(text.slice(0, start.from));
  const finishes = endsLabel.exec(text.slice(start.until, end.from));
  return Boolean(begins && finishes && begins[1].trim() === finishes[1].trim());
}

function quoteContext(body: string, quote: string) {
  const index = body.indexOf(quote);
  if (index < 0 || !quote) return;
  return {
    before: body.slice(Math.max(0, index - 64), index).normalize("NFKC"),
    text: quote.normalize("NFKC"),
    after: body
      .slice(index + quote.length, index + quote.length + 160)
      .normalize("NFKC"),
  };
}

// A model can return an all-day date even though the quotation contains
// one precise slot. Recover its literal clock(s), never the date itself.
// The full interval (including its role and year) is still checked below.
export function quotedPrecision(item: Statement): Statement {
  const { start, end, kind } = item;
  if (
    item.change !== "announcement" ||
    (!item.imageId && (item.related || item.youngId)) ||
    (start && start.length !== 10) ||
    (end && end.length !== 10) ||
    (!start && !end)
  )
    return item;
  const text = item.evidence.normalize("NFKC");
  const { points, invalid } = readPoints(text);
  const [first, last] = points;
  if (
    invalid ||
    !first ||
    points.length > 2 ||
    (last && !boundTogether(first, last, text))
  )
    return item;
  if (!first.clock && !last?.clock) return item;
  const stamp = (day: string | null, time?: string) =>
    day && time ? `${day}T${time}` : day;
  if (!last) {
    if (start && end && start !== end) return item;
    if (kind === "deadline" && end)
      return { ...item, start: null, end: stamp(end, first.clock) };
    if (kind === "activity" && start)
      return { ...item, start: stamp(start, first.clock), end: null };
    return item;
  }
  if (start && end && start > end) return item;
  const preciseStart = stamp(start, first.clock);
  const preciseEnd = stamp(end, last.clock);
  if (preciseStart && preciseEnd && preciseStart >= preciseEnd) return item;
  return { ...item, start: preciseStart, end: preciseEnd };
}

// Official links use the same source clock and temporal role as new
// activities. A range's end is not a competing start on the same day.
export function quotedSchedule(quote: string, body = quote) {
  const context = quoteContext(body, quote);
  if (!context) return;
  const { text, before, after } = context;
  const { points, invalid } = readPoints(text, before, after);
  const [point, last, extra] = points;
  if (
    invalid ||
    extra ||
    (last &&
      (!last.continuation ||
        last.month !== point.month ||
        last.day !== point.day))
  )
    return;
  if (!point) {
    // A partial date or a quotation cut off mid-clock is not a relative date.
    for (const clock of text.matchAll(clockHead)) {
      const value = readClock(text + after, clock.index);
      if (value === null || (value && value.until > text.length)) return;
    }
    return { day: undefined };
  }
  if (
    !compatibleRole(point, "activity") ||
    (last && !compatibleRole(last, "activity"))
  )
    return;
  return {
    year: point.year?.toString(),
    month: pad(point.month),
    day: pad(point.day),
    time: point.clock,
  };
}

export function groundedTimeReference(
  quote: string,
  actual: Date,
  dayOnly: boolean,
  article: Article,
) {
  const context = quoteContext(article.body, quote);
  if (!context) return false;
  const { points, invalid } = readPoints(
    context.text,
    context.before,
    context.after,
  );
  return (
    !invalid &&
    points.length === 1 &&
    compatibleRole(points[0], "activity") &&
    sameTime(points[0], actual, dayOnly, article)
  );
}

export function titleContradictsSchedule(
  { startsAt, startDay }: Interval,
  article: Article,
) {
  if (!startsAt) return false;
  const { points, invalid } = readPoints(article.title.normalize("NFKC"));
  const [date, another] = points;
  if (invalid || !date || another || date.role === "deadline") return false;
  const timestamp = formatShanghaiTimestamp(startsAt);
  if (
    date.month !== Number(timestamp.slice(5, 7)) ||
    date.day !== Number(timestamp.slice(8, 10)) ||
    (date.year !== undefined && date.year !== Number(timestamp.slice(0, 4)))
  )
    return true;
  return Boolean(
    !startDay && date.clock && date.clock !== timestamp.slice(11, 19),
  );
}

export function groundedHeadline(interval: Interval, article: Article) {
  const other = readPoints(article.body.normalize("NFKC"));
  if (other.invalid || other.points.length) return false;
  return groundedInterval(
    interval,
    { ...article, body: article.title },
    article.title,
    "activity",
  );
}

export function groundedInterval(
  { startsAt, endsAt, startDay, endDay }: Interval,
  article: Article,
  evidence: string,
  kind: Kind,
) {
  const context = quoteContext(article.body, evidence);
  if (!context) return false;
  // Adjacent text can verify the role of a timestamp or show that the quote
  // is incomplete. Dates and times still have to come from the quote.
  let { text } = context;
  let { points, invalid } = readPoints(text, context.before, context.after);
  if (invalid) return false;
  if (!points.length) {
    // Legacy proposals may quote the affected scope immediately before a
    // separate schedule. Never look up a date elsewhere in the article.
    const following = /^[ \t]*\n([^\n]{1,120})/u.exec(context.after);
    if (
      following &&
      /^[ \t]*[^:\n]{0,24}(?:时间|日期|时段)[ \t]*:/u.test(following[1])
    ) {
      text = following[1];
      ({ points, invalid } = readPoints(text));
      if (invalid) return false;
    }
  }
  const last = endsAt && new Date(+endsAt - (endDay ? 1 : 0));
  if (!startsAt)
    return Boolean(
      last &&
        points.some(
          (point) =>
            compatibleRole(point, kind) &&
            sameTime(point, last, endDay, article),
        ),
    );
  return points.some((start, i) => {
    if (start.continuation || !compatibleRole(start, kind)) return false;
    const end = points[i + 1];
    const paired = Boolean(end && boundTogether(start, end, text));
    if (paired && !compatibleRole(end, kind)) return false;
    const rollover = paired && earlierMonthDay(end, start) ? 1 : 0;
    if (
      !sameTime(
        start,
        startsAt,
        startDay,
        article,
        paired && end.year !== undefined ? end.year - rollover : undefined,
      )
    )
      return false;
    if (!last) return true;
    if (startDay && endDay && sameTime(start, last, true, article)) return true;
    return (
      paired &&
      sameTime(
        end,
        last,
        endDay,
        article,
        start.year === undefined ? undefined : start.year + rollover,
      )
    );
  });
}
