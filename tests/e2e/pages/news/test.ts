import { expect } from "@playwright/test";
import {
  expectNoPageHorizontalOverflow,
  gotoAndWaitForReady,
} from "../../utils/page-ready";
import { test } from "../../utils/publication-fixture";

test.describe("/news 新闻与通知预览", () => {
  test("publications.search-filter-literal-label", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, isolatedWorker }) => {
    await browseRun(async () => {
      const search = "alpha $` beta $& gamma $' delta $$ omega";
      for (const locale of ["en-us", "zh-cn"]) {
        await page
          .context()
          .addCookies([
            { name: "NEXT_LOCALE", value: locale, url: isolatedWorker.origin },
          ]);
        await gotoAndWaitForReady(page, "/news");
        const searchbox = page.getByRole("searchbox", {
          name: /^(搜索|Search)$/,
        });
        await searchbox.fill(search);
        await page
          .getByRole("button", { name: /^(应用筛选|Apply filters)$/ })
          .click();
        await expect
          .poll(() => {
            const url = new URL(page.url());
            return {
              pathname: url.pathname,
              query: url.searchParams.get("query"),
            };
          })
          .toEqual({ pathname: "/news", query: search });
        const filter = page
          .locator('[data-slot="active-filters"]')
          .getByRole("link")
          .filter({ hasText: search });
        await expect(filter).toBeVisible();
        await expect(filter).toHaveText(search);
        await expect(filter).toHaveAccessibleName(
          locale === "en-us"
            ? `Remove filter: ${search}`
            : `移除筛选：${search}`,
        );
        await filter.click();
        await expect
          .poll(() => {
            const url = new URL(page.url());
            return {
              pathname: url.pathname,
              query: url.searchParams.get("query"),
            };
          })
          .toEqual({ pathname: "/news", query: null });
        await expect(searchbox).toHaveValue("");
        await expect(filter).toHaveCount(0);
      }
    });
  });

  test("publications.source-directory-navigation-ownership", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page }) => {
    await browseRun(async () => {
      await gotoAndWaitForReady(page, "/news");
      // Source directory stays a single sidebar entry; do not repeat it in the
      // list page header actions (ui.route-navigation / issue #1251).
      await expect(
        page
          .locator("main")
          .getByRole("link", { name: /来源目录|Source directory/i }),
      ).toHaveCount(0);
    });
  });

  test("支持来源多选筛选并明确显示新闻类型", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      await gotoAndWaitForReady(
        page,
        `/news?source=${encodeURIComponent(fixture.sourceId)}`,
      );

      await expect(
        page.getByRole("searchbox", { name: /^(搜索|Search)$/i }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: fixture.title, exact: true }),
      ).toBeVisible();
      const moreFilters = page.getByRole("button", {
        name: /更多筛选|More filters/i,
      });
      await expect(moreFilters).toHaveAttribute("aria-expanded", "false");
      await moreFilters.click();
      const sourceFilter = page.getByRole("group", {
        name: /^(来源|Sources)$/,
      });
      await expect(
        sourceFilter.getByRole("checkbox", {
          name: fixture.sourceName,
          exact: true,
        }),
      ).toBeChecked();
      const sourceSearch = page.getByRole("searchbox", {
        name: /搜索来源名称|Search source names/i,
      });
      await sourceSearch.fill(fixture.officeSourceName);
      await expect(
        sourceFilter.getByRole("checkbox", {
          name: fixture.sourceName,
          exact: true,
        }),
      ).toBeHidden();
      await sourceFilter
        .getByRole("checkbox", { name: fixture.officeSourceName, exact: true })
        .check();
      // Closing More retains the shared draft. The only Apply submits search
      // together with the selected source union, regardless of where it is clicked.
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(moreFilters).toBeFocused();
      await page
        .getByRole("searchbox", { name: /^(搜索|Search)$/i })
        .fill("publication");
      await page
        .getByRole("button", { name: /^(应用筛选|Apply filters)$/i })
        .click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get("query"))
        .toBe("publication");
      await expect
        .poll(() => new URL(page.url()).searchParams.getAll("source"))
        .toEqual([fixture.sourceId, fixture.officeSourceId]);
      await moreFilters.click();
      await expect(sourceSearch).toHaveValue("");
      await expect(
        sourceFilter.getByRole("checkbox", {
          name: fixture.officeSourceName,
          exact: true,
        }),
      ).toBeChecked();
      await sourceFilter
        .getByRole("checkbox", { name: fixture.officeSourceName, exact: true })
        .check();
      await page
        .getByRole("button", { name: /^(应用筛选|Apply filters)$/i })
        .click();
      await expect
        .poll(() => new URL(page.url()).searchParams.getAll("source"))
        .toEqual([fixture.sourceId, fixture.officeSourceId]);
      const unionTotal = fixture.total + fixture.officeTotal;
      const items = page
        .getByRole("list", { name: /校园新闻与通知|Campus News & Notices/i })
        .getByRole("listitem");
      await expect(items).toHaveCount(20);
      await page
        .locator('[data-slot="endless-scroll"]')
        .scrollIntoViewIfNeeded();
      await expect(items).toHaveCount(unionTotal);
      await expect(
        items.getByRole("link", { name: fixture.sourceName, exact: true }),
      ).toHaveCount(fixture.total);
      await expect(
        items.getByRole("link", {
          name: fixture.officeSourceName,
          exact: true,
        }),
      ).toHaveCount(fixture.officeTotal);
      const officeTitles = await items
        .filter({
          has: page.getByRole("link", {
            name: fixture.officeSourceName,
            exact: true,
          }),
        })
        .getByRole("heading")
        .allTextContents();

      // Narrowing the same union to notices leaves only the office source's
      // rows, which is the AND of the type and source facets.
      await page.getByRole("radio", { name: /^(通知|Notice)$/i }).click();
      // Type changes are also draft edits; URL and rows stay applied until Apply.
      expect(new URL(page.url()).searchParams.get("type")).toBeNull();
      await expect(items).toHaveCount(unionTotal);
      await page
        .getByRole("button", { name: /^(应用筛选|Apply filters)$/i })
        .click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get("type"))
        .toBe("notice");
      await expect(
        page.getByRole("radio", { name: /^(通知|Notice)$/i }),
      ).toBeChecked();
      await expect(items).toHaveCount(fixture.officeTotal);
      await expect(items.getByRole("heading")).toHaveText(officeTitles);
      await expect(
        items.getByRole("link", {
          name: fixture.officeSourceName,
          exact: true,
        }),
      ).toHaveCount(fixture.officeTotal);
      await expect(
        page.getByRole("link", { name: fixture.title, exact: true }),
      ).toHaveCount(0);
      await expect(
        page
          .getByRole("link", { name: "E2E office publication", exact: false })
          .first(),
      ).toBeVisible();
    });
  });

  test("高级筛选应用当前搜索草稿并重置页码", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      await gotoAndWaitForReady(
        page,
        `/news?source=${encodeURIComponent(fixture.sourceId)}&page=2`,
      );
      await page
        .getByRole("searchbox", { name: /^(搜索|Search)$/i })
        .fill("publication");
      await page
        .getByRole("button", { name: /更多筛选|More filters/i })
        .click();
      const dialog = page.getByRole("dialog", {
        name: /更多筛选|More filters/i,
      });
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("checkbox", { name: fixture.officeSourceName, exact: true })
        .check();
      await dialog
        .getByRole("button", { name: /^(应用筛选|Apply filters)$/i })
        .click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get("query"))
        .toBe("publication");
      await expect
        .poll(() => new URL(page.url()).searchParams.get("page"))
        .toBeNull();
      await expect
        .poll(() => new URL(page.url()).searchParams.getAll("source"))
        .toEqual([fixture.sourceId, fixture.officeSourceId]);
      await expect(
        page.getByRole("searchbox", { name: /^(搜索|Search)$/i }),
      ).toHaveValue("publication");
    });
  });

  test("浏览器返回关闭筛选并恢复网址中的已应用条件", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      await gotoAndWaitForReady(
        page,
        `/news?source=${encodeURIComponent(fixture.sourceId)}`,
      );
      const toggle = page.getByRole("button", {
        name: /更多筛选|More filters/i,
      });
      await toggle.click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("checkbox", { name: fixture.officeSourceName, exact: true })
        .check();
      await dialog
        .getByRole("button", { name: /^(应用筛选|Apply filters)$/i })
        .click();
      await expect(dialog).toBeHidden();
      await expect
        .poll(() => new URL(page.url()).searchParams.getAll("source"))
        .toEqual([fixture.sourceId, fixture.officeSourceId]);
      await toggle.click();
      await expect(
        dialog.getByRole("checkbox", {
          name: fixture.officeSourceName,
          exact: true,
        }),
      ).toBeChecked();
      await page.goBack();
      await expect
        .poll(() => new URL(page.url()).searchParams.getAll("source"))
        .toEqual([fixture.sourceId]);
      await expect(dialog).toBeHidden();
      await toggle.click();
      await expect(
        dialog.getByRole("checkbox", { name: fixture.sourceName, exact: true }),
      ).toBeChecked();
      await expect(
        dialog.getByRole("checkbox", {
          name: fixture.officeSourceName,
          exact: true,
        }),
      ).not.toBeChecked();
    });
  });

  test("支持按组织层级聚合筛选", { tag: "@Publication/Web" }, async ({
    browseRun,
    page,
    publication: fixture,
  }) => {
    await browseRun(async () => {
      await gotoAndWaitForReady(page, "/news?organizationLevel=office");

      // An office-level filter keeps the office source's notices and drops the
      // university-level fixture entirely.
      await expect(
        page
          .getByRole("link", { name: `E2E office publication`, exact: false })
          .first(),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: fixture.title, exact: true }),
      ).toHaveCount(0);

      await page
        .getByRole("button", { name: /更多筛选|More filters/i })
        .click();
      const levelFilter = page.getByRole("group", {
        name: /按组织层级筛选|Filter by organization level/i,
      });
      await expect(
        levelFilter.getByRole("checkbox", { name: /机关部处|Administrative/i }),
      ).toBeChecked();
      await expect(
        levelFilter.getByRole("checkbox", { name: /学校机关|^University$/i }),
      ).not.toBeChecked();

      await levelFilter
        .getByRole("checkbox", { name: /学校机关|^University$/i })
        .check();
      await page
        .getByRole("button", { name: /^(应用筛选|Apply filters)$/i })
        .click();
      await expect(
        page.getByRole("link", { name: fixture.title, exact: true }),
      ).toBeVisible();
    });
  });

  test("连续加载支持键盘并在详情返回后保留列表和筛选", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      const sourceQuery = `source=${encodeURIComponent(fixture.sourceId)}`;
      await gotoAndWaitForReady(page, `/news?${sourceQuery}`);
      const listUrl = page.url();
      const items = page
        .getByRole("list", { name: /校园新闻与通知|Campus News & Notices/i })
        .getByRole("listitem");
      await expect(items).toHaveCount(20);
      const nextPage = page.getByRole("link", { name: /加载更多|Load more/i });
      await expect(nextPage).toHaveAttribute(
        "href",
        `/news?${sourceQuery}&page=2`,
      );
      await page.getByRole("searchbox").fill("Unsubmitted search");
      await nextPage.evaluate((node) =>
        (node as HTMLElement).focus({ preventScroll: true }),
      );
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(listUrl);
      await expect(items).toHaveCount(fixture.total);
      await expect(page.getByRole("searchbox")).toHaveValue(
        "Unsubmitted search",
      );
      await expect(nextPage).toHaveCount(0);
      await expect(page.locator('[data-slot="list-pagination"]')).toHaveCount(
        0,
      );

      await items.last().getByRole("heading").getByRole("link").click();
      await expect(page).toHaveURL((url) => url.pathname.startsWith("/news/"));
      await page.goBack();
      await expect(page).toHaveURL(listUrl);
      await expect(items).toHaveCount(fixture.total);
      expect(new URL(page.url()).searchParams.get("source")).toBe(
        fixture.sourceId,
      );
    });
  });

  test("从详情返回保留筛选和分页，可逐项移除筛选", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      const listHref = `/news?type=news&source=${encodeURIComponent(fixture.sourceId)}&page=2`;
      await gotoAndWaitForReady(page, listHref);
      const article = page
        .getByRole("list", { name: /校园新闻与通知|Campus News & Notices/i })
        .getByRole("heading")
        .first()
        .getByRole("link");
      await article.click();
      const back = page.getByRole("link", {
        name: /返回新闻与通知|Back to news and notices/i,
      });
      await expect(back).toHaveAttribute("href", listHref);
      await back.click();
      await expect(page).toHaveURL(new URL(listHref, page.url()).href);
      await page
        .getByRole("link", {
          name: new RegExp(
            `移除筛选：${fixture.sourceName}|Remove filter: ${fixture.sourceName}`,
          ),
        })
        .click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get("source"))
        .toBeNull();
      await expect
        .poll(() => new URL(page.url()).searchParams.get("page"))
        .toBeNull();
      await expect(
        page.getByRole("radio", { name: /^(新闻|News)$/i }),
      ).toBeChecked();
      // Clicking the active type must not leave the group with no current selection.
      await page.getByRole("radio", { name: /^(新闻|News)$/i }).click();
      await expect(
        page.getByRole("radio", { name: /^(新闻|News)$/i }),
      ).toBeChecked();
    });
  });

  test("ui.list-table-7", { tag: "@Publication/Web" }, async ({
    browseRun,
    page,
    publication: fixture,
  }) => {
    await browseRun(async () => {
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await gotoAndWaitForReady(
          page,
          `/news?source=${encodeURIComponent(fixture.sourceId)}`,
        );
        const list = page.getByRole("list", {
          name: /校园新闻与通知|Campus News & Notices/i,
        });
        const rows = list.getByRole("listitem");
        await expect(rows).toHaveCount(20);
        await expect(
          list
            .getByRole("heading", { level: 2 })
            .getByRole("link", { name: fixture.title, exact: true }),
        ).toBeVisible();
        const layout = await rows.evaluateAll(
          (elements, firstTitle) =>
            elements.map((row) => {
              const heading = row.querySelector("h2");
              const title = heading?.querySelector("a");
              const metadata = heading?.nextElementSibling;
              const source = metadata?.querySelector("a");
              // The first fixture publication is at Shanghai midnight; the other
              // twenty publications are one minute apart on the preceding day.
              const expectedDate =
                title?.textContent?.trim() === firstTitle
                  ? "2026-09-01"
                  : "2026-08-31";
              const date = [...(metadata?.querySelectorAll("span") ?? [])].find(
                (element) => element.textContent?.trim() === expectedDate,
              );
              if (!heading || !title || !metadata || !source || !date)
                throw new Error(
                  "News row lacks its title, source or publication date",
                );
              const titleBox = title.getBoundingClientRect();
              const sourceBox = source.getBoundingClientRect();
              const dateBox = date.getBoundingClientRect();
              return {
                firstTag: row.firstElementChild?.tagName,
                title: title.textContent?.trim(),
                destination: title.getAttribute("href"),
                titleVisible: title.checkVisibility({
                  opacityProperty: true,
                  visibilityProperty: true,
                }),
                source: source.textContent?.trim(),
                sourceVisible: source.checkVisibility({
                  opacityProperty: true,
                  visibilityProperty: true,
                }),
                dateVisible: date.checkVisibility({
                  opacityProperty: true,
                  visibilityProperty: true,
                }),
                titleTop: titleBox.top,
                titleBottom: titleBox.bottom,
                metadataTop: Math.min(sourceBox.top, dateBox.top),
                titleFont: Number.parseFloat(getComputedStyle(title).fontSize),
                metadataFont: Math.max(
                  Number.parseFloat(getComputedStyle(source).fontSize),
                  Number.parseFloat(getComputedStyle(date).fontSize),
                ),
              };
            }),
          fixture.title,
        );
        for (const row of layout) {
          expect(row.firstTag).toBe("H2");
          expect(row.title).toBeTruthy();
          expect(row.destination).toMatch(/^\/news\/[^?]+/);
          expect(row.titleVisible).toBe(true);
          expect(row.source).toBe(fixture.sourceName);
          expect(row.sourceVisible).toBe(true);
          expect(row.dateVisible).toBe(true);
          expect(row.titleTop).toBeLessThan(row.metadataTop);
          expect(row.titleBottom).toBeLessThanOrEqual(row.metadataTop);
          expect(row.titleFont).toBeGreaterThan(row.metadataFont);
        }
      }
    });
  });

  test("移动端默认首屏能看到文章且长摘要不撑宽页面", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoAndWaitForReady(
        page,
        `/news?source=${encodeURIComponent(fixture.sourceId)}`,
      );
      const firstArticle = page.getByRole("link", {
        name: fixture.title,
        exact: true,
      });
      await expect(firstArticle).toBeInViewport();
      await expect(
        page.getByRole("button", { name: /更多筛选|More filters/i }),
      ).toHaveAttribute("aria-expanded", "false");
      await expectNoPageHorizontalOverflow(page);
    });
  });

  test("越界页重定向到保留筛选条件的最后一页", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      const sourceQuery = `source=${encodeURIComponent(fixture.sourceId)}`;
      await gotoAndWaitForReady(page, `/news?${sourceQuery}&page=9999`);

      await expect(page).toHaveURL(
        new RegExp(`/news\\?${sourceQuery}&page=2$`),
      );
      await expect(
        page
          .getByRole("list", { name: /校园新闻与通知|Campus News & Notices/i })
          .getByRole("listitem"),
      ).toHaveCount(fixture.total - 20);
      await expect(page.locator('[data-slot="list-pagination"]')).toHaveCount(
        0,
      );
      await expect(page.locator('[data-slot="endless-scroll"]')).toHaveCount(0);
    });
  });

  test("详情页显示正文和来源链接", { tag: "@Publication/Web" }, async ({
    browseRun,
    page,
    publication: fixture,
  }) => {
    await browseRun(async () => {
      await gotoAndWaitForReady(page, `/news/${fixture.id}`);

      await expect(
        page.getByRole("heading", { name: fixture.title }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "This is the body text rendered by the public detail page.",
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /查看来源原文|View source page/i }),
      ).toHaveAttribute("href", fixture.canonicalUrl);
      await expect(
        page.locator("[data-slot='card']").filter({ hasText: "<script" }),
      ).toHaveCount(0);
      const body = page.locator(".publication-body");
      const image = body.getByRole("img", { name: "Inline publication image" });
      await expect(image).toHaveAttribute("src", fixture.imageUrl);
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          image.evaluate(
            (node: HTMLImageElement) => node.complete && node.naturalWidth > 0,
          ),
        )
        .toBe(true);
      const blocks = await body
        .locator(":scope > p")
        .evaluateAll((nodes) =>
          nodes.map((node) =>
            node.querySelector("img") ? "image" : node.textContent,
          ),
        );
      expect(blocks.slice(0, 4)).toEqual([
        "This is the body text rendered by the public detail page.",
        "第二段正文，验证段间距与首行缩进。",
        "image",
        "This paragraph follows the inline image.",
      ]);
      await expect(
        page.getByText(
          "Legacy plain text must not be used as the rendered body.",
        ),
      ).toHaveCount(0);
      await expect(
        page.getByRole("heading", {
          name: /^(图片|Images|媒体|Media|附件|Attachments)$/i,
        }),
      ).toHaveCount(0);
    });
  });

  test("本站图片接口读取缓存并支持条件请求", {
    tag: "@Publication/Web",
  }, async ({ run, request, publication: fixture }) => {
    await run(async () => {
      const response = await request.get(fixture.imageUrl);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("image/png");
      const etag = response.headers().etag;
      expect(etag).toBeTruthy();
      const unchanged = await request.get(fixture.imageUrl, {
        headers: { "If-None-Match": etag },
      });
      expect(unchanged.status()).toBe(304);
      for (const hash of ["a".repeat(64), "invalid"]) {
        const missing = await request.get(`/api/publications/images/${hash}`);
        expect(missing.status()).toBe(hash === "invalid" ? 400 : 404);
        expect(missing.headers()["cache-control"]).toBe("no-store");
      }
      const detail = await request.get(`/api/publications/${fixture.id}`);
      expect(detail.status()).toBe(200);
      expect((await detail.json()).revision.bodyMarkdown).toContain(
        fixture.imageUrl,
      );
    });
  });

  test("移动端新闻详情保持正文可读且无横向溢出", {
    tag: "@Publication/Web",
  }, async ({ browseRun, page, publication: fixture }) => {
    await browseRun(async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoAndWaitForReady(page, `/news/${fixture.id}`, {
        expectNoHorizontalOverflow: true,
      });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(
        page.getByText(
          "This is the body text rendered by the public detail page.",
        ),
      ).toBeVisible();
      const paragraphs = page.locator(".publication-body > p");
      const metrics = await paragraphs.nth(1).evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          font: Number.parseFloat(style.fontSize),
          indent: Number.parseFloat(style.textIndent),
          gap: Number.parseFloat(style.marginBlockStart),
        };
      });
      expect(metrics.indent).toBe(0);
      expect(metrics.gap).toBeCloseTo(metrics.font);
      const summary = page.getByRole("button", {
        name: /文章摘要|Article summary/i,
      });
      await expect(summary).toHaveAttribute("aria-expanded", "false");
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoPageHorizontalOverflow(page);
        await paragraphs.first().scrollIntoViewIfNeeded();
        await expect(paragraphs.first()).toBeInViewport();
        await summary.click();
        await expect(summary).toHaveAttribute("aria-expanded", "true");
        await expectNoPageHorizontalOverflow(page);
        await summary.click();
      }
      const sourceLink = page.getByRole("link", {
        name: /查看来源原文|View source page/i,
      });
      await sourceLink.scrollIntoViewIfNeeded();
      await expect(sourceLink).toBeInViewport();
    });
  });

  test("详情页无效 id 返回 404", { tag: "@Publication/Web" }, async ({
    browseRun,
    page,
  }) => {
    await browseRun(async () => {
      const response = await gotoAndWaitForReady(
        page,
        "/news/not-existing-publication",
        { expectMainContent: false },
      );
      expect(response?.status()).toBe(404);
      await expect(page.locator("h1")).toHaveText("404");
    });
  });
});
