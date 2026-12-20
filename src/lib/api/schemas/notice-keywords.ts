import { z } from "zod";
import {
  normalizeNoticeText,
  noticeTopics,
} from "@/features/publications/lib/notice-topics";

const aliases = new Map([
  ["班车", "校车"],
  ["校园巴士", "校车"],
  ["东区", "东校区"],
  ["西区", "西校区"],
  ["高新园区", "高新校区"],
  ["保研", "推免"],
  ["推荐免试", "推免"],
  ["医疗保险", "医保"],
]);

export const NOTICE_KEYWORD_LIMIT = 20;

export function normalizeKeyword(value: string) {
  const text = normalizeNoticeText(value);
  return aliases.get(text) ?? text;
}

export function isNoticeTopic(keyword: string) {
  return (noticeTopics as readonly string[]).includes(keyword);
}

export const noticeKeyword = z
  .string()
  .max(160)
  .transform(normalizeKeyword)
  .pipe(
    z
      .string()
      .min(2)
      .max(40)
      .regex(/^[^\p{Cc}\p{Cf}]+$/u)
      .refine(
        (value) => Array.from(value).length >= 2 && /[\p{L}\p{N}]/u.test(value),
      ),
  );

export const noticeKeywordInput = z.strictObject({
  keyword: noticeKeyword,
  subscribed: z.boolean(),
});
export const noticeKeywordState = z.strictObject({
  keyword: z.string(),
  subscribed: z.boolean(),
});
export const noticeKeywordList = z.strictObject({
  keywords: z.array(z.string()),
});
