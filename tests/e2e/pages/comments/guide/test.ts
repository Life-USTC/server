import { expect } from "@playwright/test";
import { gotoAndWaitForReady } from "../../../utils/page-ready";
import { test } from "../../../utils/public-worker";

test("/community/comments/guide 重定向到标准 Markdown 指南", {
  tag: "@Comment/Web",
}, async ({ page, publicFlow }) => {
  await publicFlow.run(async () => {
    await gotoAndWaitForReady(page, "/community/comments/guide", {
      waitUntil: "load",
    });
    await expect(page).toHaveURL(/\/guides\/markdown-support$/);
  });
});
