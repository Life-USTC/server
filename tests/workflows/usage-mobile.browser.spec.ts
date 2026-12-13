import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("the iPhone guide keeps the download in view and opens one labeled screen at a time", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 320, height: 640 } : { width: 1280, height: 720 },
  );
  const screenshots: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/images/mobile-app/screenshot-"))
      screenshots.push(path);
  });
  await page.goto("/usage/mobile");
  const main = page.getByRole("main");
  const download = main.getByRole("link", { name: /App Store/ });
  await expect(download).toBeInViewport({ ratio: 1 });
  await expect(download).toHaveAttribute(
    "href",
    "https://apps.apple.com/us/app/life-ustc/id1660437438",
  );
  const nav = main.getByRole("navigation", { name: "App previews" });
  const preview = main.getByRole("link", { name: /View full size/ });
  for (const [index, label] of [
    "Home",
    "Timetable",
    "Exams",
    "Grades",
  ].entries()) {
    const link = nav.getByRole("link", { name: new RegExp(`^${label}`) });
    if (index > 0) {
      if (isMobile) await link.tap();
      else {
        await link.press("Enter");
        await expect(link).toBeFocused();
      }
    }
    await expect(link).toHaveAttribute("aria-current", "page");
    const src = `/images/mobile-app/screenshot-0${index + 1}.png`;
    await expect(preview).toHaveAttribute("href", src);
    const image = preview.getByRole("img");
    await expect(image).toHaveAttribute("src", src);
    await image.evaluate((el: HTMLImageElement) => el.decode());
    expect(screenshots).toHaveLength(index + 1);
  }
  await page.goBack();
  await expect(nav.getByRole("link", { name: /^Exams/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(preview.getByRole("img")).toHaveAccessibleName(/countdown/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, locale: "zh-CN" });

  test("a shared screen and the other previews work as ordinary links", async ({
    page,
  }) => {
    await page.goto("/usage/mobile?screen=grades");
    const main = page.getByRole("main");
    await expect(main.getByRole("img", { name: /成绩单/ })).toBeVisible();
    await main.getByRole("link", { name: /^课表/ }).click();
    await expect(main.getByRole("img", { name: /一周课表/ })).toHaveAttribute(
      "src",
      "/images/mobile-app/screenshot-02.png",
    );
    await expect(main.getByRole("link", { name: /App Store/ })).toBeVisible();
  });
});
