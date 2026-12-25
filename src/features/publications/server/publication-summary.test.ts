import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeNoticeText } from "../lib/notice-topics";
import { analyzePublication } from "./publication-analysis";
import { publicationListSummary } from "./publication-summary";

const schoolDescription =
  "中国科大管理学院创建于1995年，学院致力于培养具有创新思维、全球视野、社会责任的管理领袖和管理精英，为社会发展和经济建设做出贡献。2015获得AACSB认证---系全球首家按照AACSB最新标准获得认证和国内首家EDP（高层管理者培训与发展项目）获得认证的单位。";
const article = {
  sourceId: "unit-som-ustc-edu-cn",
  title: "夏季讲座安排",
  publicationType: "notice",
} as const;

test("omit the School of Management site description from previews and keyword analysis", () => {
  assert.equal(
    publicationListSummary(article.sourceId, article.title, schoolDescription),
    "",
  );
  const { keywordText } = analyzePublication({
    ...article,
    summary: schoolDescription,
  });
  assert.equal(keywordText, normalizeNoticeText(article.title));
});

test("keep the same text from another publisher and longer article summaries", () => {
  for (const { sourceId, summary } of [
    { sourceId: "unit-sppm-ustc-edu-cn", summary: schoolDescription },
    {
      sourceId: article.sourceId,
      summary: `${schoolDescription}本次讲座将于周五举行。`,
    },
  ]) {
    assert.equal(
      publicationListSummary(sourceId, article.title, summary),
      summary,
    );
    assert.ok(
      analyzePublication({
        ...article,
        sourceId,
        summary,
      }).keywordText.includes(normalizeNoticeText(summary)),
    );
  }
});
