import {
  normalizeNoticeText,
  noticeTopics,
  publicationTopicNames,
} from "@/features/publications/lib/notice-topics";
import {
  publicSearchTerms,
  searchQuestionText,
} from "@/features/search/lib/public-search";
import { Prisma } from "@/generated/prisma/client";
import { parseDateInput } from "@/lib/time/parse-date-input";

const calendarDay =
  /(?<!\d)(?:(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]|(\d{4})-(\d{2})-(\d{2})(?!\d))/gu;
// A date quoted as event evidence can constrain a match even without a
// searchable topic. Keep it on the same calendar grammar as dated questions.
export function quotedSchedule(quote: string) {
  const text = quote
    .normalize("NFKC")
    .replace(
      /(?<!\d)(\d{4})[./](\d{1,2})[./](\d{1,2})(?!\d)/gu,
      "$1年$2月$3日",
    );
  const [date, another] = text.matchAll(calendarDay);
  const clock = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/u.exec(text);
  return {
    year: date && (date[1] || date[4]),
    month: date && (date[2] ?? date[5]).padStart(2, "0"),
    day: date && (date[3] ?? date[6]).padStart(2, "0"),
    multiple: Boolean(another),
    time: clock && `${clock[1].padStart(2, "0")}:${clock[2]}`,
  };
}
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
const dayParts = new Map([
  ["凌晨", [0, 6]],
  ["早上", [6, 12]],
  ["上午", [6, 12]],
  ["中午", [11, 14]],
  ["下午", [12, 18]],
  ["晚上", [18, 24]],
]);
const leading = new Set(["的", "在", "还", "会", "要", "有", "还有", "哪些"]);
const trailing = new Set(["的", "在", "吗", "呢"]);
const concepts = new Map<string, string>([
  ...noticeTopics.map((name) => [name, name] as const),
  ...publicationTopicNames,
]);
const longestConcept = Math.max(
  ...Array.from(concepts.keys(), (term) => term.length),
);

function subject(text: string) {
  const words = Array.from(segmenter.segment(text.trim()), (s) => s.segment);
  while (words.length > 1 && leading.has(words[0])) words.shift();
  while (words.length > 1 && trailing.has(words.at(-1) ?? "")) words.pop();
  // Use existing topic aliases only at word boundaries. Keep the remaining
  // building or event name together, even if ICU splits it into characters.
  let campus = "",
    topic = "";
  let start = 0,
    end = words.length;
  let prefix = "",
    suffix = "";
  for (let i = 0; i < words.length; i++) {
    prefix += words[i];
    if (prefix.length > longestConcept) break;
    const candidate = concepts.get(prefix);
    if (candidate?.endsWith("校区")) {
      campus = candidate;
      start = i + 1;
      if (words[start] === "的") start++;
      break;
    }
  }
  // Look back only as far as the longest alias. Retain the longest match.
  for (let i = words.length - 1; i >= start; i--) {
    suffix = words[i] + suffix;
    if (suffix.length > longestConcept) break;
    const candidate = concepts.get(suffix);
    if (candidate) {
      topic = candidate;
      end = i;
    }
  }
  if (topic && end > start && words[end - 1] === "的") end--;
  const name = words.slice(start, end).join("").trim();
  return [campus, name, topic].filter(Boolean).join(" ");
}

// A date on a reviewed occurrence is different from a publication window.
// Keep the ordinary literal search untouched, including unsupported syntax.
export function datedQuestion(query: string) {
  const text = normalizeNoticeText(searchQuestionText(query));
  if (!publicSearchTerms(text).length || /[不没无非]|排除|除了/u.test(text))
    return;
  const [match, other] = text.matchAll(calendarDay);
  if (!match || other) return;
  const year = match[1] || match[4] || undefined;
  const month = (match[2] ?? match[5]).padStart(2, "0");
  const day = (match[3] ?? match[6]).padStart(2, "0");
  if (year === "0000" || !parseDateInput(`${year ?? "2000"}-${month}-${day}`))
    return;
  const before = text.slice(0, match.index);
  let after = text.slice(match.index + match[0].length).trimStart();
  const first = segmenter.segment(after).containing(0)?.segment;
  const part = first && dayParts.get(first);
  const time = /^([01]?\d|2[0-3]):([0-5]\d)(?!\d|:)/u.exec(after);
  let from = 0,
    until = 1440;
  if (time) {
    from = Number(time[1]) * 60 + Number(time[2]);
    until = from + 1;
    after = after.slice(time[0].length);
  } else if (first && part) {
    from = part[0] * 60;
    until = part[1] * 60;
    after = after.slice(first.length);
  }
  const topic = [subject(before), subject(after)].filter(Boolean).join(" ");
  if (!publicSearchTerms(topic).length) return;
  return { topic, year, month, day, from, until };
}

type DatedQuestion = NonNullable<ReturnType<typeof datedQuestion>>;

// Compute the Shanghai window for each candidate year. A yearless question
// can find past and upcoming statements, including year-crossing intervals.
// Precision matters. A day-only deadline is inclusive and supplies no hour.
export function itemDate({ year, month, day, from, until }: DatedQuestion) {
  const precise = from !== 0 || until !== 1440;
  // Nine consecutive years include every possible month/day, even around
  // a non-leap century. LIMIT also gives Postgres a bounded row estimate.
  const years = year
    ? Prisma.sql`(VALUES (${Number(year)}::int))`
    : Prisma.sql`(SELECT generate_series(extract(year FROM bounds.lo)::int,
        extract(year FROM bounds.hi)::int) LIMIT 9)`;
  return Prisma.sql`(
    ${precise ? Prisma.sql`(i."startsAt" IS NULL OR NOT i."startDay") AND (i."endsAt" IS NULL OR NOT i."endDay") AND` : Prisma.empty}
    EXISTS (
      SELECT FROM (
        SELECT coalesce(i."startsAt",last_at)+interval '8 hours' AS lo,
               coalesce(last_at,i."startsAt")+interval '8 hours' AS hi
        FROM (SELECT i."endsAt"-CASE WHEN i."endDay" THEN interval '1 millisecond' ELSE interval '0' END AS last_at) e
      ) bounds
      CROSS JOIN LATERAL ${years} AS y(year_no)
      CROSS JOIN LATERAL (SELECT make_date(y.year_no,${Number(month)}::int,1) + ${Number(day) - 1}::int AS target) AS d
      WHERE extract(day FROM target)=${Number(day)}
        AND (bounds.lo,bounds.hi) OVERLAPS
          (target + ${from}::int * interval '1 minute',target + ${until}::int * interval '1 minute')
    )
  )`;
}
