import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("welcome discards stale matches and adds only new sections before returning to the original page", async ({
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

  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const jwId = randomInt(60_000_000, 70_000_000);
  const code = `WL${jwId}.01`;
  const target = "/catalog/sections/9902001?view=table#schedule";
  const term = page.getByRole("combobox", { name: "Semester" });
  const codes = page.getByRole("textbox", { name: "Section or course codes" });
  const match = page.getByRole("button", { name: "Match sections" });
  const existing = page.getByRole("checkbox", { name: /ENVS3002\.01/ });
  const section = page.getByRole("checkbox", { name: code });
  const next = page.getByRole("link", { name: "Continue", exact: true });

  await db.connect();
  try {
    const {
      rows: [added],
    } = await db.query<{ id: number }>(
      `INSERT INTO "Section" ("jwId", code, "courseId", "semesterId")
       SELECT $1, $2, "courseId", "semesterId" FROM "Section" WHERE "jwId" = 9902003
       RETURNING id`,
      [jwId, code],
    );
    await page.goto(
      `/account/welcome?step=subscriptions&callbackUrl=${encodeURIComponent(target)}`,
    );
    await term.selectOption({ label: "Spring 2026" });
    await codes.fill("ENVS3002.01");

    // Hold a real lookup open while the student replaces the pasted codes.
    await db.query("BEGIN");
    try {
      await db.query('LOCK TABLE "Section" IN ACCESS EXCLUSIVE MODE');
      const pending = page.waitForRequest(
        "**/api/workspace/subscriptions/query",
        { timeout: 5_000 },
      );
      await match.click();
      const lookup = await pending;
      const cancelled = page.waitForEvent("requestfailed", {
        predicate: (request) => request === lookup,
        timeout: 5_000,
      });
      await codes.fill(`ENVS3002.01\n${code}\nIS3003.09`);
      await cancelled;
    } finally {
      await db.query("ROLLBACK");
    }

    await match.click();
    await expect(existing).toBeDisabled();
    await expect(existing).toBeChecked();
    await expect(section).toBeChecked();
    await expect(page.getByText("Did you mean IS3003.01?")).toBeVisible();
    await term.selectOption({ label: "Fall 2025" });
    await expect(section).toHaveCount(0);
    await term.selectOption({ label: "Spring 2026" });
    await match.click();
    await section.press("Space");
    await expect(
      page.getByRole("button", { name: "Subscribe (0 selected)" }),
    ).toBeDisabled();
    await section.press("Space");
    const batch = page.waitForRequest("**/api/workspace/subscriptions/batch");
    await page.getByRole("button", { name: "Subscribe to 1 section" }).click();
    expect((await batch).postDataJSON()).toEqual({
      action: "add",
      sectionIds: [added.id],
    });
    await expect(
      page.getByText("Added 1 new section to Life@USTC"),
    ).toBeVisible();
    await expect(codes).toHaveValue("IS3003.09");

    await next.click();
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await term.selectOption({ label: "Spring 2026" });
    await codes.fill(code);
    await match.click();
    await expect(section).toBeChecked();
    await expect(section).toBeDisabled();
    await page.getByRole("link", { name: "Skip for now" }).click();
    await expect(next).toHaveAttribute("href", target);
    await next.click();
    await expect(page).toHaveURL(target);
  } finally {
    await db.query('DELETE FROM "Section" WHERE "jwId" = $1 AND code = $2', [
      jwId,
      code,
    ]);
    await db.end();
  }
});
