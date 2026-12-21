import { SEARCH_TERM_LIMIT } from "@/lib/query-filter-helpers";

// Only whole search terms expand. Matching a fragment of a name or a URL
// must not turn it into a different subject.
const synonyms = [
  ["中国科学技术大学", "中国科大", "中科大", "USTC"],
  ["计算机科学与技术学院", "计算机学院", "计院"],
  ["信息科学技术学院", "信息学院", "信院"],
  ["数学科学学院", "数学学院", "数院"],
  ["少年班学院", "少院"],
  ["苏州高等研究院", "苏高院"],
  ["人工智能", "AI"],
  ["研究生招生考试", "研究生考试", "研招考试", "考研"],
  ["推荐免试", "推免", "保研"],
  ["医疗保险", "医保"],
  ["志愿者", "志愿服务", "义工"],
  ["求职", "就业", "找工作"],
  ["郭沫若奖学金", "郭奖"],
  ["实习岗位对接会", "实习岗位供需对接会"],
  ["模拟考试", "模考"],
  ["摄影协会", "摄协"],
];

const alternatives = new Map(
  synonyms.flatMap((words) =>
    words.map((word) => [word.toLowerCase(), words] as const),
  ),
);

/** Keep the original query for display and navigation. Never rewrite a URL,
 * a pattern or an over-limit phrase into a different search. */
export function searchQuestionText(query: string) {
  if (!publicSearchTerms(query).length) return query;
  const text = query
    .replace(/^(?:请问(?:一下)?|麻烦)[，,、\s]*/u, "")
    .replace(
      /^(?:(?:请|能不能|能否)?帮(?:我|忙)|我?想)(?:搜索|查询|查找|知道|了解|看看|找|查|搜|看)(?:一下|下)?\s*/u,
      "",
    )
    .replace(
      /^(?:请(?:查询|查找|搜索)|(?:查询|查找|搜索)\s+|请?(?:查看一下|查一下|搜一下|找一下|找一找|搜一搜|查一查|看一下))\s*/u,
      "",
    )
    .replace(/[？?]+$/u, "")
    .trim();
  return text.length >= 2 ? text : query;
}

/** Resolve explicit course, instructor and link questions only for public
 * catalog search. Keep both the instructor and the course when supplied. */
export function catalogQuestionText(query: string) {
  if (!publicSearchTerms(query).length) return query;
  const text = searchQuestionText(query);
  const teacher = text.match(
    /^([\p{Script=Han}·]{2,8})老师(?:(?:开|上|教|有)(?:什么|哪些)|的)课(?:程)?$/u,
  );
  if (teacher) return teacher[1];
  const section = text.match(
    /^([\p{Script=Han}·]{2,8})老师(?:教的|上的|的)(.{2,})$/u,
  );
  if (section) {
    const terms = `${section[1]} ${section[2]}`;
    if (publicSearchTerms(terms).length) return terms;
  }
  const subject = text
    .replace(
      /^(?:(?:谁|哪位老师)(?:在)?教|(?:怎么|如何)(?:登录|访问|打开))\s*/u,
      "",
    )
    .replace(
      /(?:有(?:哪些|几个)(?:教学)?班(?:级)?|有哪些老师(?:教|上)?|(?:是|由)?(?:谁|哪位老师)(?:教|上)(?:的)?|的任课老师(?:是谁)?|(?:的)?(?:入口|网址|链接)(?:在哪(?:里)?|是什么)?|(?:怎么|如何)(?:登录|访问|打开))$/u,
      "",
    )
    .trim();
  return subject.length >= 2 ? subject : text;
}

/** Every group is required. Empty means match the original phrase only. */
export function publicSearchTerms(query: string) {
  if (/[\\%_]/u.test(query) || query.includes("://")) return [];
  const words = [...new Set(query.toLowerCase().split(/\s+/u).filter(Boolean))];
  if (words.length > SEARCH_TERM_LIMIT) return [];
  return words.map((word) => ({
    word,
    aliases:
      alternatives.get(word)?.filter((term) => term.toLowerCase() !== word) ??
      [],
  }));
}

export function publicSearchAliases(query: string | undefined) {
  const groups = publicSearchTerms(query ?? "");
  const entered = new Set(groups.map(({ word }) => word));
  const aliases = groups.flatMap(({ aliases }) => aliases);
  return [
    ...new Set(aliases.filter((term) => !entered.has(term.toLowerCase()))),
  ];
}
