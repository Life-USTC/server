import { expect, test } from "@playwright/test";

test("the Markdown guide can load every math font under the Worker font policy", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("font-src"))
      violations.push(message.text());
  });
  const response = await page.goto("/guides/markdown-support");
  expect(response?.headers()["content-security-policy"]).toContain(
    "font-src 'self'",
  );
  await expect(page.locator(".katex").first()).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    const math = [...document.fonts].filter((face) =>
      face.family.startsWith("KaTeX"),
    );
    await Promise.all(math.map((face) => face.load()));
    return math.map((face) => face.family);
  });
  expect(loaded).toContain("KaTeX_Size3");
  expect(violations).toEqual([]);
});
