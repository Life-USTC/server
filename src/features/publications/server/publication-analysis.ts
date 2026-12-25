import {
  type NoticeTopic,
  normalizeNoticeText,
  noticeTopics,
  publicationTopicNames,
} from "../lib/notice-topics";
import { siteDescriptions } from "./publication-site-descriptions";

// Refresh map destinations on current revisions, including historical publications.
export const PUBLICATION_ANALYSIS_VERSION = 8;

export type Article = {
  sourceId: string;
  title: string;
  summary?: string | null;
  bodyText?: string | null;
  publishedAt?: Date | string | null;
  publicationType: "news" | "notice" | "other";
};

const names = new Map<NoticeTopic, string[]>(
  noticeTopics.map((topic) => [topic, [topic]]),
);
for (const [name, topic] of publicationTopicNames) names.get(topic)?.push(name);

function excerpt(value?: string | null) {
  return value
    ?.slice(0, 600)
    .replace(/[\uD800-\uDBFF]$/u, "")
    .trim();
}

export function analyzePublication(article: Article) {
  const { publicationType } = article;
  const summary = excerpt(article.summary);
  const boilerplate =
    summary && siteDescriptions.get(article.sourceId)?.includes(summary);
  const fields = [
    article.title,
    boilerplate ? undefined : summary,
    excerpt(article.bodyText),
  ]
    .filter((field): field is string => Boolean(field))
    .map(normalizeNoticeText);
  const keywordText = [...new Set(fields)].join("\n");
  const topics = noticeTopics.filter((topic) =>
    names.get(topic)?.some((name) => keywordText.includes(name)),
  );
  return { publicationType, topics, keywordText };
}
