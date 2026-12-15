import { expect, test } from "@playwright/test";

for (const [surface, path, action] of [
  ["workspace", "/workspace/homeworks", "Add homework"],
  ["section", "/catalog/sections/9902002", "Create"],
] as const) {
  test(`recover a ${surface} homework draft after losing connectivity and publish it once`, async ({
    page,
  }) => {
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();

    await page.goto(path);
    const open = page.getByRole("button", { name: action, exact: true });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "New Homework" });
    const title = dialog.getByRole("textbox", { name: "Title", exact: true });
    const details = dialog.getByRole("textbox", { name: "Details" });
    const team = dialog.getByRole("checkbox", { name: "Team required" });
    const submit = dialog.getByRole("button", { name: "Create homework" });
    const name = `Group report ${crypto.randomUUID()}`;
    const description = "Submit one **report** per team.";
    if (surface === "workspace") {
      const section = dialog.getByRole("combobox", { name: "Section" });
      await section.selectOption({
        label:
          "Cryptographic Engineering: Principles and Practice · Lin Jingqiang, Wang Wei · Spring 2026",
      });
      await expect(section).toHaveValue("2");
    }
    await title.fill("   ");
    await submit.click();
    await expect(dialog.getByRole("alert")).toHaveText(
      surface === "workspace"
        ? "Please enter a homework title."
        : "Homework title is required",
    );
    await title.fill(name);
    await details.fill(description);
    await team.check();
    await dialog
      .getByRole("button", { name: "Other optional settings" })
      .click();
    await page.setViewportSize({ width: 640, height: 320 });
    await page.context().setOffline(true);
    try {
      await submit.click();
      const error = dialog
        .getByRole("alert")
        .filter({ hasText: "Check the homework list" });
      await expect(error).toBeInViewport({ ratio: 1 });
      await title.focus();
      await expect(title).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByText("Title", { exact: true })).toBeInViewport();
      await expect(error).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      await expect(
        dialog.getByRole("button", { name: "Cancel", exact: true }),
      ).toBeInViewport({ ratio: 1 });
      await expect(
        page.getByText("Homework created", { exact: true }),
      ).toHaveCount(0);
      await expect(page).toHaveURL(path);
      await expect(title).toHaveValue(name);
      await expect(details).toHaveValue(description);
      if (surface === "workspace") {
        await expect(
          dialog.getByRole("combobox", { name: "Section" }),
        ).toHaveValue("2");
      }
      await expect(team).toBeChecked();
      await expect(
        dialog.getByRole("button", { name: "Hide optional settings" }),
      ).toBeVisible();
      await expect(submit).toBeEnabled();
    } finally {
      await page.context().setOffline(false);
    }

    let saved: { id: string; title: string }[] = [];
    try {
      await submit.click();
      await expect(dialog).toBeHidden();
      const list = await page.request.get(
        "/api/workspace/homeworks?pageSize=50",
      );
      await expect(list).toBeOK();
      saved = (await list.json()).data.filter(
        (item: { title: string }) => item.title === name,
      );
      expect(saved).toHaveLength(1);
      const item = await page.request.get(
        `/api/community/section-homeworks/${saved[0].id}`,
      );
      await expect(item).toBeOK();
      expect((await item.json()).homework).toMatchObject({
        title: name,
        sectionId: surface === "workspace" ? 2 : 1,
        description: { content: description },
        requiresTeam: true,
        isMajor: false,
        createdBy: { username: "dev-user" },
      });
      await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
      if (surface === "workspace") {
        const preview = "Submit one report per team.";
        const card = page.locator(`[id="homework-${saved[0].id}"]`);
        await expect(card.getByText(preview, { exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Table", exact: true }).click();
        const row = page.getByRole("row").filter({
          has: page.getByRole("link", { name, exact: true }),
        });
        await expect(row.getByText(preview, { exact: true })).toBeVisible();
        await page.setViewportSize({ width: 320, height: 660 });
        const table = page.getByRole("region", {
          name: "Homework",
          exact: true,
        });
        await table.focus();
        await expect(table).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await expect
          .poll(() => table.evaluate((element) => element.scrollLeft))
          .toBeGreaterThan(0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.setViewportSize({ width: 640, height: 320 });
      }
      await open.click();
      await expect(title).toBeEmpty();
      await expect(details).toBeEmpty();
      await expect(team).not.toBeChecked();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    } finally {
      for (const { id } of saved) {
        await expect(
          await page.request.delete(`/api/community/section-homeworks/${id}`),
        ).toBeOK();
      }
    }
  });
}
