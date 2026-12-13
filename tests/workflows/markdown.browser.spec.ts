import { expect, type Response, test } from "@playwright/test";

test("the guide starts with small Plex fonts and can load every script on demand", async ({
  page,
}) => {
  const requests: Response[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.startsWith("/static/fonts/ibm-plex/"))
      requests.push(response);
  });

  await page.goto("/guides/markdown-support");
  const used = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((face) => face.status === "loaded")
      .map((face) => face.family);
  });
  expect(used).toContain("IBM Plex Sans");
  expect(used).toContain("IBM Plex Mono");

  // The guide includes prose, emphasis and code. Together they should
  // transfer less than just the original 234 KB regular face.
  const files = await Promise.all(requests.map((response) => response.body()));
  const bytes = files.reduce((sum, file) => sum + file.length, 0);
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(200_000);

  // A missing asset in a less common script would otherwise go unnoticed.
  await page.evaluate(async () => {
    const faces = [...document.fonts].filter((face) =>
      face.family.startsWith("IBM Plex"),
    );
    await Promise.all(faces.map((face) => face.load()));
  });
});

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

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("all five examples and their previews are readable", async ({
    page,
  }) => {
    await page.goto("/guides/markdown-support");
    const main = page.getByRole("main");
    await expect(main.locator("pre code")).toHaveCount(5);
    await expect(
      main.locator("strong").filter({ hasText: "Bold" }),
    ).toBeVisible();
    await expect(main.getByRole("table")).toBeVisible();
    await expect(main.locator(".katex")).toHaveCount(2);
    await expect(main.getByText("Marked text", { exact: true })).toBeVisible();
    await expect(main.locator("pre code").last()).toContainText(
      "/images/icon.png",
    );
    await expect(main.getByAltText("Life@USTC icon")).toBeVisible();
  });
});
