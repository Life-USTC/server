import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";

const messages = {
  "en-us": enUsMessages,
  "zh-cn": zhCnMessages,
} as const;

const sceneCopy = {
  "zh-cn": {
    news: {
      searchPlaceholder: "搜索校园报道、校内人物或来源…",
      sourcesPageTitle: "新闻来源",
      otherSceneSearch: "在公告中搜索",
    },
    notice: {
      searchPlaceholder: "搜索申请、截止时间或安排…",
      sourcesPageTitle: "公告来源",
      otherSceneSearch: "在新闻中搜索",
    },
  },
  "en-us": {
    news: {
      searchPlaceholder: "Search campus stories, people or sources…",
      sourcesPageTitle: "News sources",
      otherSceneSearch: "Search notices",
    },
    notice: {
      searchPlaceholder: "Search applications, deadlines or schedules…",
      sourcesPageTitle: "Notice sources",
      otherSceneSearch: "Search news",
    },
  },
} as const;

export function getPublicationPageCopy(
  locale: AppLocale,
  type?: "news" | "notice",
) {
  const { publications, shell } = messages[locale];
  const destination = type === "notice" ? "notices" : "news";
  const scene = type ? sceneCopy[locale][type] : undefined;
  return {
    ...publications,
    searchPlaceholder:
      scene?.searchPlaceholder ?? publications.searchPlaceholder,
    sourcesPageTitle: scene?.sourcesPageTitle ?? publications.sourcesPageTitle,
    otherSceneSearch: scene?.otherSceneSearch,
    campus: messages[locale].campusUpdates,
    pageTitle: type ? shell.destinations[destination] : publications.pageTitle,
    pageDescription: type
      ? shell.hub.descriptions[destination]
      : publications.pageDescription,
    applyShort: messages[locale].common.applyShort,
    retry: messages[locale].comments.retry,
    endlessScroll: messages[locale].common.endlessScroll,
  };
}
