import { expect, test } from "@playwright/test";

for (const {
  locale,
  verify,
  copied,
  endpoint,
  endpointCopied,
  steps,
  privacy,
} of [
  {
    locale: "en-US",
    verify: "same section codes and IDs",
    copied: "Copied",
    endpoint: "Copy MCP endpoint",
    endpointCopied: "Endpoint copied",
    steps: [
      ["Connection or protocol error", "Streamable HTTP"],
      ["Sign-in expired", "Reconnect Life@USTC"],
      ["Connected, but no tools appear", "catalog_section_search"],
      ["Cloudflare verification appears", "cloudflare_challenge"],
      ["The tool ran, but the answer did not load", "check what was saved"],
    ],
    privacy: "Leave out tokens, account details and private chat links",
  },
  {
    locale: "zh-CN",
    verify: "核对回答中的班号和教学班编号",
    copied: "已复制",
    endpoint: "复制 MCP 端点",
    endpointCopied: "端点已复制",
    steps: [
      ["连接失败或协议不兼容", "Streamable HTTP"],
      ["授权已过期", "重新连接 Life@USTC"],
      ["已连接，但看不到工具", "catalog_section_search"],
      ["出现 Cloudflare 验证", "cloudflare_challenge"],
      ["工具已运行，但回答加载失败", "先核对保存结果"],
    ],
    privacy: "不要提供令牌、账号信息或私人对话链接",
  },
] as const) {
  test.describe(locale, () => {
    test.use({ locale, permissions: ["clipboard-read", "clipboard-write"] });

    test("copy one public section search and recover at each step", async ({
      page,
    }, testInfo) => {
      const mobile = testInfo.project.name === "mobile";
      await page.setViewportSize({ width: mobile ? 360 : 1280, height: 860 });
      await page.goto("/usage/mcp?client=claude");
      const main = page.getByRole("main");
      const query = main.getByRole("button", {
        name: /catalog_section_search/,
      });
      await expect(
        main.getByRole("tab", { name: /Claude.ai/ }),
      ).toHaveAttribute("aria-selected", "true");
      const copyEndpoint = main.getByRole("button", { name: endpoint });
      const notices = page.getByRole("region", { name: "Notifications" });
      await copyEndpoint.press("Enter");
      await expect(notices.getByText(endpointCopied)).toBeVisible();
      await expect(copyEndpoint).toBeFocused();
      await copyEndpoint.press("Enter");
      await expect(notices.getByText(endpointCopied)).toHaveCount(1);
      await expect(main).not.toContainText(endpointCopied);
      await query.click();
      await expect(notices.getByText(copied, { exact: true })).toBeVisible();
      await expect(notices).not.toContainText(endpointCopied);
      await expect(query).not.toContainText(copied);
      const prompt = await page.evaluate(() => navigator.clipboard.readText());
      expect(prompt).toMatch(
        /catalog_section_search.*search=计算机视觉.*limit=3/,
      );
      expect(prompt).toContain("jwId");
      await expect(main.getByText(verify)).toBeVisible();

      await main.getByRole("tab", { name: /ChatGPT/ }).click();
      await expect(page).toHaveURL(/client=chatgpt/);
      await expect(notices).toHaveCount(0);
      await expect(query).toContainText(prompt);
      await expect(main.getByText(privacy)).toBeVisible();
      for (const [name, advice] of steps) {
        const trigger = main.getByRole("button", { name });
        if (mobile) await trigger.tap();
        else await trigger.press("Enter");
        const panel = main.getByRole("region", { name });
        await expect(panel).toContainText(advice);
        await expect(trigger).toHaveAttribute("aria-expanded", "true");
        await expect
          .poll(() =>
            panel.evaluate(
              (element) =>
                element.clientHeight > 0 &&
                element.scrollHeight <= element.clientHeight &&
                element.scrollWidth <= element.clientWidth,
            ),
          )
          .toBe(true);
        await trigger.press("Space");
        await expect(panel).toBeHidden();
      }

      await page.goBack();
      await expect(
        main.getByRole("tab", { name: /Claude.ai/ }),
      ).toHaveAttribute("aria-selected", "true");
      await expect(query).toContainText(prompt);
    });
  });
}

test.describe("guides without JavaScript", () => {
  test.use({ locale: "en-US", javaScriptEnabled: false });

  test("examples remain selectable while copying is unavailable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const main = page.getByRole("main");
    await page.goto("/usage/mcp?client=claude");
    const instructions = main.getByRole("link", {
      name: "Official Claude connector instructions",
    });
    await instructions.scrollIntoViewIfNeeded();
    await expect(instructions).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth - clientWidth;
      }),
    ).toBeLessThanOrEqual(0);
    await expect(
      main.getByRole("button", { name: "Copy MCP endpoint" }),
    ).toBeDisabled();
    const prompt = main.getByRole("button", { name: /catalog_section_search/ });
    await expect(prompt).toBeDisabled();
    await expect(prompt).toHaveCSS("user-select", "text");
    await expect(prompt).toContainText("search=计算机视觉");
    await page.goto("/usage/cli");
    const install = main.getByRole("button", { name: /go install/ });
    await expect(install).toBeDisabled();
    await expect(install).toHaveCSS("user-select", "text");
    await expect(install).toContainText(
      "github.com/Life-USTC/CLI/cmd/life-ustc@latest",
    );
  });
});
