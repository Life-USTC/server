import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("install and public CLI examples copy just the command and keep the output readable", async ({
  page,
  context,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/usage/cli");
  const main = page.getByRole("main");
  await expect(main.getByText(/v0\.3\.0.*2026/)).toBeVisible();

  const install = main.getByRole("button", { name: /go install/ });
  await install.press("Enter");
  await expect(install).toHaveAccessibleName(/Copied/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "go install github.com/Life-USTC/CLI/cmd/life-ustc@latest",
  );

  const examples = main.getByRole("article");
  await expect(examples).toHaveCount(3);
  for (const [index, command] of [
    'life-ustc catalog course -s "线性代数" --no-interactive --limit 3',
    "life-ustc catalog bus --all --limit 4",
    'life-ustc catalog teacher -s "zhang" --no-interactive --limit 3',
  ].entries()) {
    const row = examples.nth(index);
    const trigger = row.getByRole("button");
    if (isMobile) await trigger.tap();
    else await trigger.press("Enter");
    await expect(trigger).toContainText("Copied");
    await expect(install).toHaveAccessibleName(/Copy install command/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      command,
    );
    const result = row.locator("pre");
    await expect(result).toBeVisible();
    await expect(result).toHaveCSS("white-space", "pre");
    expect(
      await result.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await expect(examples.first().locator("pre")).toContainText("线性代数(1)");
  await expect(examples.last().locator("pre")).toContainText("张一鸣");
});

test("a blocked clipboard keeps a selectable command and can recover without reloading", async ({
  page,
  context,
}) => {
  await page.goto("/usage/cli");
  const cdp = await context.newCDPSession(page);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  const origin = new URL(page.url()).origin;
  await cdp.send("Browser.setPermission", {
    browserContextId: targetInfo.browserContextId,
    origin,
    permission: { name: "clipboard-write", allowWithoutSanitization: false },
    setting: "denied",
  });
  const main = page.getByRole("main");
  const bus = main.getByRole("button", { name: /catalog bus/ });
  await bus.click();
  const fallback = main.getByRole("textbox", { name: /copy it manually/ });
  const command = "life-ustc catalog bus --all --limit 4";
  await expect(fallback).toHaveValue(command);
  await fallback.focus();
  await expect(fallback).toHaveJSProperty("selectionStart", 0);
  await expect(fallback).toHaveJSProperty("selectionEnd", command.length);

  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });
  await bus.press("Enter");
  await expect(fallback).toHaveCount(0);
  await expect(bus).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    command,
  );
});
