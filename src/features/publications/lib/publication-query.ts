import {
  publicSearchTerms,
  searchQuestionText,
} from "@/features/search/lib/public-search";
import { SEARCH_TERM_LIMIT } from "@/lib/query-filter-helpers";
import {
  type NoticeTopic,
  normalizeNoticeText,
  noticeTopicAliases,
  noticeTopics,
} from "./notice-topics";

export type PublicationPeriod =
  | "today"
  | "yesterday"
  | "week"
  | "lastWeek"
  | "month"
  | "lastMonth"
  | "sevenDays"
  | "thirtyDays"
  | "year"
  | "lastYear";
type Focus = "application" | "results" | "schedule";
export type PublicationQuery = {
  topics: NoticeTopic[];
  text: string;
  type?: "news" | "notice";
  period?: PublicationPeriod;
  focus?: Focus;
};

const periods = new Map<string, PublicationPeriod>([
  ["今天", "today"],
  ["今日", "today"],
  ["昨天", "yesterday"],
  ["昨日", "yesterday"],
  ["这周", "week"],
  ["本周", "week"],
  ["上周", "lastWeek"],
  ["这个月", "month"],
  ["本月", "month"],
  ["上个月", "lastMonth"],
  ["上月", "lastMonth"],
  ["今年", "year"],
  ["去年", "lastYear"],
  ["today", "today"],
  ["yesterday", "yesterday"],
  ...[
    "近一周",
    "近7天",
    "近七天",
    "最近一周",
    "最近7天",
    "最近七天",
    "过去一周",
  ].map((word) => [word, "sevenDays"] as const),
  ...[
    "近一个月",
    "近30天",
    "最近一个月",
    "最近30天",
    "近期",
    "最近",
    "最新",
    "recent",
    "latest",
  ].map((word) => [word, "thirtyDays"] as const),
]);

const subjects = new Map<string, NoticeTopic>([
  ...noticeTopics.map((topic) => [topic, topic] as const),
  ...noticeTopicAliases,
  ["通勤车", "校车"],
  ["摆渡车", "校车"],
  ["校园班车", "校车"],
  ["高新", "高新校区"],
  ["太湖路园区", "太湖路校区"],
  ["本科", "本科生"],
  ["硕士生", "研究生"],
  ["博士生", "研究生"],
  ["校园无线网", "校园网"],
  ["宿舍", "住宿"],
  ["shuttle", "校车"],
  ["shuttles", "校车"],
  ["gaoxin", "高新校区"],
  ["scholarship", "奖学金"],
  ["scholarships", "奖学金"],
  ["undergraduate", "本科生"],
  ["undergraduates", "本科生"],
]);

export function topicNames(topic: NoticeTopic) {
  return [...subjects]
    .filter(
      ([word, value]) =>
        word !== topic && value === topic && /[\u4e00-\u9fff]/u.test(word),
    )
    .map(([word]) => word);
}

export function mainPublicationTopic(topics: NoticeTopic[]) {
  if (topics.length === 1) return topics[0];
  const subjects = topics.filter(
    (word) => !/(?:校区|本科生|研究生)$/u.test(word),
  );
  return subjects.length === 1 ? subjects[0] : undefined;
}

const kinds = new Map<string, "notice" | "news">([
  ["通知", "notice"],
  ["公告", "notice"],
  ["通告", "notice"],
  ["通知公告", "notice"],
  ["新闻", "news"],
  ["报道", "news"],
  ["notices", "notice"],
  ["notice", "notice"],
  ["news", "news"],
]);
const actions = new Map<string, Focus>([
  ...[
    "申请",
    "申报",
    "评选",
    "报名",
    "能报",
    "可报",
    "申请截止",
    "报名截止",
    "applications",
  ].map((word) => [word, "application"] as const),
  ...[
    "名单",
    "公示",
    "评选结果",
    "初评结果",
    "评审结果",
    "评选公示",
    "获奖名单",
    "评选名单",
    "申请结果",
  ].map((word) => [word, "results"] as const),
  ...[
    "怎么安排",
    "是怎么安排",
    "时刻表",
    "时刻",
    "时间表",
    "运行安排",
    "运行时间",
    "调整",
    "开放时间",
    "开放安排",
    "几点开门",
    "几点闭馆",
    "什么时候开门",
    "什么时候到",
    "几点到",
    "怎么坐",
    "什么时候发车",
    "几点开",
    "班次",
    "几点发车",
    "几点出发",
    "什么时候开",
    "发车时间",
    "几点",
    "schedule",
  ].map((word) => [word, "schedule"] as const),
]);

// Longest match first. A word must be understood in full or remain a literal
// term, so “本科生院” and “新闻发布会” never turn into broad topic queries.
const vocabulary = [
  ...subjects.keys(),
  ...periods.keys(),
  ...kinds.keys(),
  ...actions.keys(),
  "从",
  "到",
  "去",
  "往",
  "至",
  "和",
  "的",
  "有",
  "有没有",
  "有哪些",
  "哪些",
  "有什么",
  "还有",
  "什么",
  "有无",
  "相关",
  "关于",
  "有关",
  "学校",
  "我校",
  "校内",
  "校园",
  "校园里",
  "学校里",
  "现在",
  "发布",
  "怎么",
  "可以",
  "能",
  "吗",
  "呢",
  "呀",
  "如何",
  "会",
  "会不会",
  "需要",
  "开通",
  "什么时候",
  "时间",
  "安排",
  "情况",
  "了",
].sort((a, b) => b.length - a.length);

function readWord(word: string) {
  // A press conference is an event, even though 新闻 + 发布 + 会 are
  // individually valid parts of a question.
  if (word.includes("新闻发布会")) return;
  const tokens: string[] = [];
  while (word) {
    const token = vocabulary.find((candidate) => word.startsWith(candidate));
    if (!token) return;
    tokens.push(token);
    word = word.slice(token.length);
  }
  return tokens;
}

// An explicit frame can surround a name outside the topic vocabulary, for
// example “最近有哪些量子讲座通知”. Keep the entire name as a required term.
function framedSubject(word: string) {
  const suffix = word.match(/的?(通知|公告|通告|新闻|报道|公示)$/u);
  const stem = suffix ? word.slice(0, suffix.index) : word;
  const period = vocabulary.find(
    (token) => periods.has(token) && stem.startsWith(token),
  );
  const body = stem.slice(period?.length ?? 0);
  const subject = body.replace(
    /^(?:有哪些|有没有|有什么|有无|的)?(?:关于)?/u,
    "",
  );
  if (!suffix && !(period && subject !== body)) return;
  if (subject.length < 2) return;
  return { subject, period, suffix: suffix?.[1] };
}

const englishPhrases = new Map([
  ["gaoxin campus", "高新校区"],
  ["east campus", "东校区"],
  ["west campus", "西校区"],
  ["campus shuttle", "校车"],
  ["campus shuttles", "校车"],
  ["campus news", "新闻"],
  ["campus notices", "通知"],
  ["this week", "本周"],
  ["last week", "上周"],
  ["this month", "本月"],
  ["last month", "上月"],
  ["this year", "今年"],
  ["last year", "去年"],
]);
const englishPhrase = new RegExp(
  `\\b(?:${[...englishPhrases.keys()].join("|")})\\b`,
  "gu",
);

/** Understand bounded campus questions without dropping unfamiliar names,
 * year numbers, negation or other user-supplied terms. */
export function publicationQuery(
  query: string,
  explicitType?: PublicationQuery["type"],
): PublicationQuery | undefined {
  const text = searchQuestionText(query);
  const normalized = normalizeNoticeText(text);
  if (!publicSearchTerms(query).length || !publicSearchTerms(normalized).length)
    return;
  const parsed: PublicationQuery = { topics: [], text: "" };
  const literal: string[] = [];
  let framed = false;
  let asksTime = false;
  const words = normalized
    .replace(englishPhrase, (match) => englishPhrases.get(match) ?? match)
    .replace(/\bfor (?=undergraduates?\b)/gu, "")
    .split(/[\s,、]+/u)
    .filter(Boolean);
  for (const raw of words) {
    // An admission or award year can differ from the date of the post.
    const year = raw.match(/^(?:19|20)\d{2}年?(?=[\u4e00-\u9fff])/u);
    const word = raw.slice(year?.[0].length ?? 0);
    let tokens = readWord(word);
    if (!tokens) {
      const frame = framedSubject(word);
      if (frame) {
        framed = true;
        literal.push(frame.subject);
        tokens = [frame.period, frame.suffix].filter((token): token is string =>
          Boolean(token),
        );
      }
    }
    if (!tokens) {
      literal.push(raw);
      continue;
    }
    if (year) literal.push(year[0]);
    for (const token of tokens) {
      if (token === "时间" || token === "安排") asksTime = true;
      const subject = subjects.get(token);
      const period = periods.get(token);
      const type = kinds.get(token);
      const focus = actions.get(token);
      if (subject && !parsed.topics.includes(subject))
        parsed.topics.push(subject);
      if (period) {
        if (parsed.period && parsed.period !== period) return;
        parsed.period = period;
      }
      if (type) {
        if (parsed.type && parsed.type !== type) return;
        parsed.type = type;
      }
      if (focus) {
        if (parsed.focus && parsed.focus !== focus) return;
        parsed.focus = focus;
      }
    }
  }
  if (parsed.topics.length + new Set(literal).size > SEARCH_TERM_LIMIT) return;
  if (asksTime && !parsed.focus && parsed.topics.includes("校车"))
    parsed.focus = "schedule";
  if (parsed.focus && !parsed.type && (parsed.topics.length || framed))
    parsed.type = "notice";
  if (!parsed.topics.length && !framed && !parsed.type) {
    if (text === query) return;
    return { topics: [], text };
  }
  parsed.text = literal.join(" ");
  if (explicitType && parsed.type && explicitType !== parsed.type) {
    // Let a reader switch from calls for applications to reporting on the
    // same topic without requiring an application form in the report.
    parsed.type = explicitType;
    parsed.focus = undefined;
  }
  return parsed;
}
