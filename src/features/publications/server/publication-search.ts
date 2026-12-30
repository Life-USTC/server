import {
  mainPublicationTopic,
  type PublicationPeriod,
  type PublicationQuery,
  publicationQuery,
  topicNames,
} from "@/features/publications/lib/publication-query";
import { publicSearchTerms } from "@/features/search/lib/public-search";
import { Prisma } from "@/generated/prisma/client";
import { escapeLikePattern } from "@/lib/db/sql-table-filter";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type { PublicationReadFilters } from "./publication-public-read-service";
import { siteDescriptions } from "./publication-site-descriptions";

const publishers = [...siteDescriptions.keys()];
const descriptions = JSON.stringify(Object.fromEntries(siteDescriptions));
// PostgreSQL's space class omits non-breaking spaces and the byte order mark.
const spaces = "[[:space:]\u00a0\u2007\u202f\ufeff]+";

// Keep LIKE/ILIKE on the indexed column. Reject only complete labels for
// this publisher, without dropping matches from the title or URL.
function summaryMatch(test: Prisma.Sql) {
  return Prisma.sql`(${test} AND (p."sourceId" <> ALL(${publishers}::text[]) OR
    NOT ((${descriptions}::jsonb -> p."sourceId") ?
      btrim(regexp_replace(p.summary, ${spaces}, ' ', 'g')))))`;
}

// Chinese terms and digits have no case variants. LIKE can skip the
// locale-dependent case conversion on every summary for these searches.
function matchOperator(word: string) {
  return word.toLowerCase() !== word.toUpperCase()
    ? Prisma.sql`ILIKE`
    : Prisma.sql`LIKE`;
}

// A venue name alone cannot establish an event.
const eventPatterns = new Map([
  ["活动", "活动(?!中心|室)"],
  ["学术报告", "学术报告(?!厅)"],
  ["预告", "预告(?!片|篇)"],
]);

function termMatch(word: string, aliases: string[], eventName?: string) {
  // A reader can still search for 预告片 literally. Only exclude trailers
  // when 预告 is a separate requirement in a question about an event.
  const pattern =
    eventName && (word === eventName || word === "预告")
      ? eventPatterns.get(word)
      : undefined;
  if (pattern) {
    // Skip the regex when the word is absent. Separate LIKE and regex
    // predicates underestimate matches and can rescan the campus list
    // for every event. CASE keeps the two tests together.
    const literal = `%${word}%`;
    const inTitle = Prisma.sql`(CASE WHEN p.title LIKE ${literal} THEN p.title ~ ${pattern} ELSE false END)`;
    const inSummary = summaryMatch(
      Prisma.sql`(CASE WHEN p.summary LIKE ${literal} THEN p.summary ~ ${pattern} ELSE false END)`,
    );
    return {
      word,
      inTitle,
      either: Prisma.sql`(${inTitle} OR ${inSummary})`,
    };
  }
  // Preserve case in expanded acronyms so 人工智能 cannot match “Air”.
  const patterns = [word, ...aliases].map((term) => `%${term}%`);
  const test = Prisma.sql`${matchOperator(word)} ANY(${patterns}::text[])`;
  const inTitle = Prisma.sql`p.title ${test}`;
  const inSummary = summaryMatch(Prisma.sql`p.summary ${test}`);
  return {
    word,
    inTitle,
    either: Prisma.sql`(${inTitle} OR ${inSummary})`,
  };
}

function phraseSearch({ query, fold }: PublicationReadFilters) {
  if (!query) return { condition: Prisma.sql`true`, score: Prisma.sql`0` };
  const pattern = `%${fold ? escapeLikePattern(query) : query}%`;
  const op = matchOperator(query);
  const title = Prisma.sql`p."title" ${op} ${pattern}`;
  const url = Prisma.sql`p."canonicalUrl" ${op} ${pattern}`;
  const summary = summaryMatch(Prisma.sql`p.summary ${op} ${pattern}`);
  const other = Prisma.sql`(${summary} OR ${url})`;
  const groups = publicSearchTerms(query);
  if (!groups.length || (groups.length === 1 && !groups[0].aliases.length)) {
    return {
      condition: Prisma.sql`(${title} OR ${other})`,
      score: Prisma.sql`CASE WHEN ${title} THEN 1 ELSE 0 END`,
    };
  }

  // Keep URL matches literal. An expanded query must cover every term in
  // a title or summary. A full phrase still wins over a scattered match.
  const matches = groups.map(({ word, aliases }) => termMatch(word, aliases));
  return {
    condition: Prisma.sql`(${url} OR (${Prisma.join(
      matches.map((m) => m.either),
      " AND ",
    )}))`,
    score: Prisma.sql`CASE
      WHEN ${title} THEN 3
      WHEN ${other} THEN 2
      WHEN ${Prisma.join(
        matches.map((m) => m.inTitle),
        " AND ",
      )} THEN 1
      ELSE 0 END`,
  };
}

export function periodFilter(period: PublicationPeriod) {
  const today = shanghaiDayjs().startOf("day");
  const week = today.subtract((today.day() + 6) % 7, "day");
  const month = today.startOf("month");
  const year = today.startOf("year");
  const tomorrow = today.add(1, "day");
  const [start, end] = {
    today: [today, tomorrow],
    yesterday: [today.subtract(1, "day"), today],
    week: [week, tomorrow],
    lastWeek: [week.subtract(1, "week"), week],
    month: [month, tomorrow],
    lastMonth: [month.subtract(1, "month"), month],
    year: [year, tomorrow],
    lastYear: [year.subtract(1, "year"), year],
    sevenDays: [today.subtract(6, "day"), tomorrow],
    thirtyDays: [today.subtract(29, "day"), tomorrow],
  }[period];
  return Prisma.sql`p."publishedAt" >= ${start.toDate()} AND p."publishedAt" < ${end.toDate()}`;
}

// Rank evidence in the title, never infer eligibility or an open deadline.
const focusSignals = {
  application: Prisma.sql`p.title ~ '申请|申报|报名|评选|遴选|招募'`,
  results: Prisma.sql`p.title ~ '结果|公示|名单|获奖|入选|公布'`,
  schedule: Prisma.sql`p.title ~ '安排|时刻|调整|时间|增开|停运|发车|运行|开放|开馆|闭馆'`,
};

// Look for positive evidence in the same small, indexed set of revisions.
// A place used as an event venue is not evidence of its opening hours.
function topicEvidence(parsed: PublicationQuery) {
  if (parsed.focus === "application")
    return Prisma.sql`AND "keywordText" ~ '申请|申报|报名|评选|遴选|招募|选拔|评定'`;
  if (parsed.focus === "schedule" && parsed.topics.includes("图书馆"))
    return Prisma.sql`AND "keywordText" ~ '开馆|闭馆|开放时间|开放安排|开放时段|延长开放|暂停开放|开放服务'`;
  return Prisma.empty;
}

// Very short free-text subjects often span unrelated words in summaries.
// For a question or date window, require headline evidence on the lexical
// path. Literal searches still cover the entire summary.
function shortSubject(parsed: PublicationQuery) {
  return (
    (parsed.matchingPhrase || parsed.period) &&
    !parsed.topics.length &&
    !parsed.eventName &&
    /^\p{Script=Han}{2}$/u.test(parsed.text)
  );
}

export function publicationSearch(filters: PublicationReadFilters) {
  const { query } = filters;
  if (!query) return phraseSearch(filters);
  const parsed = publicationQuery(query, filters.type);
  if (!parsed) return phraseSearch(filters);
  if (
    !parsed.topics.length &&
    !parsed.period &&
    !parsed.type &&
    !parsed.eventName &&
    !shortSubject(parsed)
  )
    return phraseSearch({ ...filters, query: parsed.text });
  const matchingPhrase = parsed.matchingPhrase ?? query;
  const required: Prisma.Sql[] = [];
  if (parsed.period) required.push(periodFilter(parsed.period));
  if (parsed.type && !filters.type)
    required.push(
      Prisma.sql`p."publicationType"=${parsed.type}::"PublicationType"`,
    );
  const words = publicSearchTerms(parsed.text).map(({ word, aliases }) =>
    termMatch(word, aliases, parsed.eventName),
  );
  // Another award's eligibility rules may mention this one, for example
  // "不得与国家奖学金同时申请". Do not present that as a call or result.
  required.push(
    ...words.map((m) =>
      shortSubject(parsed) || (parsed.award === m.word && parsed.focus)
        ? m.inTitle
        : m.either,
    ),
  );
  // Result announcements often quote the original call for applications.
  if (parsed.focus === "application")
    required.push(Prisma.sql`p.title !~ '结果|公示|名单|颁奖|评选出|获奖'`);
  if (parsed.focus === "results") {
    const result = summaryMatch(
      Prisma.sql`p.summary ~ '结果|公示|名单|获奖|入选|公布'`,
    );
    required.push(Prisma.sql`(${focusSignals.results} OR ${result})`);
  }
  const subjects = parsed.topics.map((topic) =>
    termMatch(topic, topicNames(topic)),
  );
  if (subjects.length) {
    // Start with the GIN index. Also retain ordinary text matches, including
    // revisions whose historical analysis is still pending. Avoid checking
    // every synonym against the entire archive for a structured question.
    // UNION lets Postgres build one set of revision IDs. With UNION ALL a
    // rare event title can trigger a new campus scan for each candidate.
    const literal =
      !parsed.period && !parsed.type
        ? Prisma.sql`UNION SELECT p."currentRevisionId" FROM "Publication" p WHERE ${phraseSearch({ ...filters, query: matchingPhrase }).condition}`
        : Prisma.empty;
    required.push(Prisma.sql`p."currentRevisionId" IN (
      SELECT "revisionId" FROM "PublicationAnalysis" WHERE topics @> ${parsed.topics}::text[]
      ${topicEvidence(parsed)}
      ${literal}
    )`);
  } else if (parsed.eventName && parsed.focus === "application") {
    // An event can be named without specifying a campus or an audience.
    required.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "PublicationAnalysis" WHERE "revisionId" = p."currentRevisionId"
      ${topicEvidence(parsed)}
    )`);
  }
  // A category query such as “校园新闻” can be fully satisfied by the
  // reader's explicit type filter in the shared visibility predicate.
  const condition = required.length
    ? Prisma.join(required, " AND ")
    : Prisma.sql`true`;
  const eventTitle = words.find(
    (word) => word.word === parsed.eventName,
  )?.inTitle;
  if (parsed.focus) {
    // A call for applications is time sensitive. An old title containing
    // every audience qualifier must not displace a newer call for that award.
    const main = mainPublicationTopic(parsed.topics);
    const subject =
      eventTitle ??
      (main ? subjects[parsed.topics.indexOf(main)].inTitle : Prisma.sql`true`);
    const signal = focusSignals[parsed.focus];
    // A course registration notice outranks an unrelated timetable that
    // mentions registration in passing. For awards, prioritize the action.
    const [primary, secondary] =
      parsed.focus === "schedule" ? [subject, signal] : [signal, subject];
    const undergrad = parsed.topics.includes("本科生");
    const graduate = parsed.topics.includes("研究生");
    const audience =
      undergrad === graduate
        ? Prisma.sql`false`
        : undergrad
          ? Prisma.sql`p.title ~ '研究生|硕士生|博士生' AND p.title !~ '本科|本研'`
          : Prisma.sql`p.title ~ '本科生' AND p.title !~ '研究生|硕士生|博士生|本研'`;
    return {
      condition,
      score: Prisma.sql`CASE WHEN ${audience} THEN -1
      WHEN ${primary} AND ${secondary} THEN 3
      WHEN ${primary} THEN 2 WHEN ${secondary} THEN 1 ELSE 0 END`,
    };
  }
  const titleTerms = [...subjects, ...words].map((m) => m.inTitle);
  // For “最新通知” a literal occurrence of 最新通知 in a summary must not
  // put an older notice ahead of today's announcements.
  if (!titleTerms.length) return { condition, score: Prisma.sql`0` };
  const title = Prisma.join(titleTerms, " AND ");
  if (eventTitle)
    return {
      condition,
      score: Prisma.sql`CASE WHEN ${title} THEN 2 WHEN ${eventTitle} THEN 1 ELSE 0 END`,
    };
  const phrase = `%${escapeLikePattern(matchingPhrase)}%`;
  if (subjects.length === 1 && !words.length)
    return {
      condition,
      score: Prisma.sql`CASE WHEN ${title} THEN 1 ELSE 0 END`,
    };
  const summary = summaryMatch(
    Prisma.sql`p.summary ${matchOperator(query)} ${phrase}`,
  );
  return {
    condition,
    score: Prisma.sql`CASE WHEN p.title ${matchOperator(query)} ${phrase} THEN 3
        WHEN ${summary} THEN 2
        WHEN ${title} THEN 1 ELSE 0 END`,
  };
}

// Semantic candidates may use different wording. Keep named and temporal
// constraints and the campus/audience the reader actually requested.
export function semanticConstraints(filters: PublicationReadFilters) {
  const parsed = filters.query && publicationQuery(filters.query, filters.type);
  if (!parsed) return Prisma.empty;
  const required: Prisma.Sql[] = [];
  if (parsed.type && !filters.type)
    required.push(
      Prisma.sql`p."publicationType"=${parsed.type}::"PublicationType"`,
    );
  if (parsed.period) required.push(periodFilter(parsed.period));
  const qualifiers = parsed.topics.filter(
    (t) => t.endsWith("校区") || t.endsWith("生"),
  );
  if (qualifiers.length)
    required.push(Prisma.sql`EXISTS (SELECT 1 FROM "PublicationAnalysis" a
      WHERE a."revisionId"=p."currentRevisionId" AND a.topics @> ${qualifiers}::text[])`);
  if (
    parsed.award ||
    parsed.eventName ||
    parsed.focus ||
    (parsed.period && shortSubject(parsed))
  )
    return Prisma.sql`AND (${publicationSearch(filters).condition})`;
  if (parsed.text && !parsed.matchingPhrase)
    required.push(
      ...publicSearchTerms(parsed.text).map(
        ({ word, aliases }) => termMatch(word, aliases).either,
      ),
    );
  return required.length
    ? Prisma.sql`AND ${Prisma.join(required, " AND ")}`
    : Prisma.empty;
}
