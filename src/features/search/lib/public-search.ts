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
  ["模拟考试", "模考"],
  ["摄影协会", "摄协"],
];

const alternatives = new Map(
  synonyms.flatMap((words) =>
    words.map((word) => [word.toLowerCase(), words] as const),
  ),
);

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
