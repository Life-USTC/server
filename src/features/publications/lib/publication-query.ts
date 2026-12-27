import {
  publicSearchTerms,
  searchQuestionText,
} from "@/features/search/lib/public-search";
import { SEARCH_TERM_LIMIT } from "@/lib/query-filter-helpers";
import {
  type NoticeTopic,
  normalizeNoticeText,
  noticeTopics,
  publicationTopicNames,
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
  matchingPhrase?: string;
  award?: string;
  eventName?: string;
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
  ...publicationTopicNames,
  ["校园班车", "校车"],
  ["高新", "高新校区"],
  ["本科", "本科生"],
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
// Only after known words have been read, keep a short award name whole.
// This distinguishes 国家奖学金 from 国家励志奖学金 without a list of donors.
const namedAward = /^(?:郭奖|[\p{Script=Han}·]{1,16}?奖学金)/u;
// A year can qualify an award or a cohort, independently of publication.
const yearPrefix = /^(?:19|20)\d{2}(?:年度?|学年|级)?(?=[\p{Script=Han}]|$)/u;
const semesters = new Set(["春季", "夏季", "秋季", "冬季"]);
const actions = new Map<string, Focus>([
  ...[
    "申请",
    "申报",
    "评选",
    "报名",
    "能报",
    "可报",
    "申请截止",
    "申请截止日期",
    "报名截止",
    "报名截止日期",
    "什么时候截止",
    "applications",
  ].map((word) => [word, "application"] as const),
  ...[
    "名单",
    "公示",
    "评选结果",
    "初评结果",
    "评审结果",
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
    "有变化",
    "有变动",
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
  ...semesters,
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
  "是什么时候",
  "时间",
  "安排",
  "情况",
  "了",
].sort((a, b) => b.length - a.length);

function readWord(word: string) {
  // A press conference is an event, even though 新闻 + 发布 + 会 are
  // individually valid parts of a question.
  if (word.includes("新闻发布会")) return;
  word = word
    .replace(/(?:面向|针对)(?=本科生|研究生|硕士生|博士生)/gu, "")
    .replace(/(?<=春季|夏季|秋季|冬季)学期/u, "")
    .replace(/(?<=调整|变化|变动)的?消息$/u, "")
    .replace(
      /^在哪(?:里|儿)?(?:查看|查询|看|查)|在哪(?:里|儿)?(?:查看|查询|看|查)$/u,
      "",
    );
  const tokens: string[] = [];
  while (word) {
    const token =
      vocabulary.find((candidate) => word.startsWith(candidate)) ??
      word.match(yearPrefix)?.[0] ??
      word.match(namedAward)?.[0];
    if (!token) return;
    tokens.push(token);
    word = word.slice(token.length);
  }
  return tokens;
}

// A campus or audience can be in the opening text while the event name
// is in the headline. Only split a question with a clear event ending.
// Keep the entire name, including modifiers that are outside our vocabulary.
const eventQualifiers = vocabulary.filter((word) => {
  const topic = subjects.get(word);
  return (
    periods.has(word) ||
    (topic && /校区$|^(?:本科生|研究生|图书馆)$/u.test(topic))
  );
});

function excludesSubject(text: string) {
  return (
    text.includes("不要") || text.includes("不含") || text.includes("排除")
  );
}

function eventQuestion(word: string, separateQualifier: boolean) {
  const question = word.replace(/(?:有哪些|有没有|有什么)?(?:吗|呢|呀)?$/u, "");
  const suffix = question.match(/的?(通知公告|通知|通告|公告|报道|新闻)$/u);
  const subject = suffix ? question.slice(0, suffix.index) : question;
  const signup = subject.match(/(?:可以|怎么|如何)?报名$/u);
  const stem = signup ? subject.slice(0, signup.index) : subject;
  const call = stem.match(
    /的?(邀请函|征稿(?:启事|函)?|预告|征集令|招聘启事)$/u,
  );
  let name = call ? stem.slice(0, call.index) : stem;
  if (
    !call &&
    !/(?:讲座|讲坛|论坛|典礼|开放日|[夏冬]令营|研讨会|招聘会|双选会|宣讲会|报告会|分享会|对接会|学术报告|活动周?)$/u.test(
      name,
    )
  )
    return;
  const tokens: string[] = [];
  let framed = separateQualifier || question !== word;
  while (name) {
    const link = name.match(
      /^(?:有哪些|有没有|有什么|有无|面向|针对|关于|有关|的)/u,
    );
    if (link) {
      framed = true;
      name = name.slice(link[0].length);
      continue;
    }
    const token =
      name.match(yearPrefix)?.[0] ??
      eventQualifiers.find((candidate) => name.startsWith(candidate));
    if (!token) break;
    const rest = name.slice(token.length);
    // 本科生院 and 研究生会 are organizations. 高新技术 is not a campus.
    if (
      /^(?:院|会|处|部)/u.test(rest) ||
      (["高新", "本科", "图书馆"].includes(token) &&
        !/^(?:的|有|关于)/u.test(rest))
    )
      return;
    tokens.push(token);
    name = rest;
  }
  // In 高新校区有哪些征稿通知 the call itself is the subject. When a
  // contest is named, allow a subtitle between its name and 征稿.
  let qualifier = call?.[1];
  if (!name && qualifier) {
    name = qualifier;
    qualifier = undefined;
  }
  if (
    (!framed && tokens.every((token) => yearPrefix.test(token))) ||
    name.length < 2 ||
    excludesSubject(name) ||
    /哪些|有没有|新闻发布会/u.test(name)
  )
    return;
  if (suffix) tokens.push(suffix[1]);
  if (signup) tokens.push("报名");
  return { name, tokens, qualifier };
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
  if (!suffix && !period) return;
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

// Stop words apply only at word boundaries in questions. Keep adjacent
// content together so an unfamiliar name remains a required phrase.
const questionWords = new Set([
  "哪里",
  "哪儿",
  "何处",
  "在哪",
  "哪些",
  "如何",
  "怎么",
  "怎样",
]);
const connectors = new Set([
  "将",
  "将要",
  "将会",
  "要",
  "会",
  "能",
  "可以",
  "找",
  "有",
  "的",
  "在",
  "才能",
]);
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });

function questionKeywords(text: string) {
  if (/[不没无非]|排除|除了/u.test(text) || readWord(text)) return;
  const terms: string[] = [];
  let question = false;
  let term = "";
  for (const { segment } of segmenter.segment(text)) {
    const marker = questionWords.has(segment);
    if (marker) question = true;
    if (marker || connectors.has(segment) || !segment.trim()) {
      if (term) terms.push(term);
      term = "";
    } else term += segment;
  }
  if (term) terms.push(term);
  if (!question || terms.join("").length < 2) return;
  const phrase = terms.join("");
  return readWord(phrase) ? phrase : terms.join(" ");
}

/** Understand bounded campus questions without dropping unfamiliar names,
 * year numbers, negation or other user-supplied terms. */
export function publicationQuery(
  query: string,
  explicitType?: PublicationQuery["type"],
): PublicationQuery | undefined {
  const text = searchQuestionText(query);
  const matchingPhrase = eventQuestion(text, false)
    ? undefined
    : questionKeywords(text);
  const normalized = normalizeNoticeText(matchingPhrase ?? text);
  if (!publicSearchTerms(query).length || !publicSearchTerms(normalized).length)
    return;
  const parsed: PublicationQuery = { topics: [], text: "" };
  if (matchingPhrase) parsed.matchingPhrase = matchingPhrase;
  const literal: string[] = [];
  let framed = false;
  let asksTime = false;
  const words = normalized
    .replace(englishPhrase, (match) => englishPhrases.get(match) ?? match)
    .replace(/\bfor (?=undergraduates?\b)/gu, "")
    .replace(/((?:19|20)\d{2}) +年/gu, "$1年")
    .split(/[\s,、]+/u)
    .filter(Boolean);
  // In “上周 讲座”, 上周 sets the date even when separated from the name.
  // Only suggest one event when all other words are known qualifiers.
  const separateQualifier =
    words.length > 1 &&
    words.filter((word) => !eventQualifiers.includes(word)).length === 1;
  for (const raw of words) {
    let tokens = readWord(raw);
    const event = tokens ? undefined : eventQuestion(raw, separateQualifier);
    if (event) {
      if (words.length === 1 || separateQualifier)
        parsed.eventName = event.name;
      tokens = event.tokens;
      framed = true;
    }
    if (!tokens) {
      const year = raw.match(yearPrefix)?.[0];
      const frame = framedSubject(raw.slice(year?.length ?? 0));
      if (frame) {
        framed = true;
        if (year) literal.push(year);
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
    for (const token of tokens) {
      // 评选 invites applications, but 评选…公示 announces the outcome.
      if (token === "评选" && tokens.includes("公示")) continue;
      if (token === "时间" || token === "安排") asksTime = true;
      const award = namedAward.test(token);
      if (award) {
        if (parsed.award && parsed.award !== token) return;
        parsed.award = token;
      }
      if (award || semesters.has(token) || yearPrefix.test(token))
        literal.push(token);
      const subject = award ? "奖学金" : subjects.get(token);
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
    if (event) {
      literal.push(event.name);
      if (event.qualifier) literal.push(event.qualifier);
    }
  }
  if (parsed.topics.length + new Set(literal).size > SEARCH_TERM_LIMIT) return;
  if (
    asksTime &&
    !parsed.focus &&
    parsed.topics.some((topic) => topic === "校车" || topic === "选课")
  )
    parsed.focus = "schedule";
  if (parsed.focus && !parsed.type && (parsed.topics.length || framed))
    parsed.type = "notice";
  if (
    !parsed.topics.length &&
    !framed &&
    !parsed.type &&
    !(parsed.period && literal.length)
  ) {
    if (matchingPhrase)
      return { topics: [], text: matchingPhrase, matchingPhrase };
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

// A relative future date can help us suggest a topic or timetable. It must
// stay in the actual article query, where it can constrain the results.
function questionSubject(query: string, intent: PublicationQuery | undefined) {
  const future = searchQuestionText(query).match(
    /^(?:明天|明日|后天|下周|下星期)的?(.+)$/u,
  );
  return future ? publicationQuery(future[1]) : intent;
}

export function asksForShuttleTimetable(
  query: string,
  intent: PublicationQuery | undefined,
) {
  if (!publicSearchTerms(query).length) return false;
  const route = questionSubject(query, intent);
  return route?.focus === "schedule" && route.topics.includes("校车");
}

/** Prefer an identified name, then a single subject over its qualifiers.
 * Only offer a literal phrase if doing so won't subscribe the entire question. */
export function subscriptionSubject(
  query: string,
  intent: PublicationQuery | undefined,
) {
  if (!publicSearchTerms(query).length) return;
  // Never turn an excluded subject into a positive subscription suggestion.
  if (excludesSubject(query) || query.includes("除了")) return;
  const subject = questionSubject(query, intent);
  const name = subject?.award ?? subject?.eventName;
  if (name) return name;
  if (subject?.topics.length) return mainPublicationTopic(subject.topics);
  const phrase = intent?.text ?? query;
  const input = intent?.type || intent?.period ? phrase : query;
  if (
    /[？?]|有没有|有哪些|怎么|什么|如何|几点|在哪|能不能|[吗呢]$/u.test(input)
  )
    return;
  return phrase || undefined;
}
