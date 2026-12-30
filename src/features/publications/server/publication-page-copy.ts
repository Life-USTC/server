import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";

const messages = {
  "en-us": enUsMessages,
  "zh-cn": zhCnMessages,
} as const;

export function getPublicationPageCopy(
  locale: AppLocale,
  type?: "news" | "notice",
) {
  const { publications, shell } = messages[locale];
  return {
    ...publications,
    campus: messages[locale].campusUpdates,
    pageTitle: type
      ? shell.destinations[type === "notice" ? "notices" : "news"]
      : publications.pageTitle,
    applyShort: messages[locale].common.applyShort,
    retry: messages[locale].comments.retry,
    endlessScroll: messages[locale].common.endlessScroll,
  };
}
