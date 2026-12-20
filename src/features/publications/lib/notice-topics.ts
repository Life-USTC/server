/** Public labels double as suggested subscriptions. They are never user data. */
export const noticeTopics = [
  "校车",
  "东校区",
  "高新校区",
  "本科生",
  "奖学金",
  "西校区",
  "中校区",
  "南校区",
  "北校区",
  "太湖路校区",
  "研究生",
  "助学金",
  "选课",
  "考试",
  "推免",
  "图书馆",
  "住宿",
  "校园网",
  "医保",
  "停水",
  "停电",
] as const;

export type NoticeTopic = (typeof noticeTopics)[number];

export const noticeTopicAliases = new Map<string, NoticeTopic>([
  ["班车", "校车"],
  ["校园巴士", "校车"],
  ["东区", "东校区"],
  ["西区", "西校区"],
  ["高新园区", "高新校区"],
  ["保研", "推免"],
  ["推荐免试", "推免"],
  ["医疗保险", "医保"],
]);

export function normalizeNoticeText(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}
