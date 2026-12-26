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

function subject(text: string) {
  const words = Array.from(segmenter.segment(text.trim()), (s) => s.segment);
  while (words.length > 1 && leading.has(words[0])) words.shift();
  while (words.length > 1 && trailing.has(words.at(-1) ?? "")) words.pop();
  // Use existing topic aliases only at word boundaries. Keep the remaining
  // building or event name together, even if ICU splits it into characters.
  let campus = "",
    topic = "";
  for (let i = 1; i <= words.length; i++) {
    const candidate = concepts.get(words.slice(0, i).join(""));
    if (candidate?.endsWith("校区")) {
      campus = candidate;
      words.splice(0, i);
      if (words[0] === "的") words.shift();
      break;
    }
  }
  for (let i = 0; i < words.length; i++) {
    const candidate = concepts.get(words.slice(i).join(""));
    if (candidate) {
      topic = candidate;
      words.splice(i);
      if (words.at(-1) === "的") words.pop();
      break;
    }
  }
  return [campus, words.join("").trim(), topic].filter(Boolean).join(" ");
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
