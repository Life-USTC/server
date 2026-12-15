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
  const id = randomInt(60_000_000, 70_000_000);
  const otherId = id + 1;
  const code = `WL${id}.01`;
  const otherCode = `WL${id}.02`;
  const pasted = `ENVS3002.01\n${code}\n${otherCode}\nIS3003.09`;
  const target = "/catalog/sections/9902001?view=table#schedule";
  const term = page.getByRole("combobox", { name: "Semester" });
  const codes = page.getByRole("textbox", { name: "Section or course codes" });
  const match = page.getByRole("button", { name: "Match sections" });
  const existing = page.getByRole("checkbox", { name: /ENVS3002\.01/ });
  const section = page.getByRole("checkbox", { name: code });
  const other = page.getByRole("checkbox", { name: otherCode });
  const next = page.getByRole("link", { name: "Continue", exact: true });

  let inserted = false;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Section" (id, "jwId", code, "courseId", "semesterId")
       VALUES ($1, $1 + 2, $3, 1, 1), ($2, $2 + 2, $4, 1, 1)`,
      [id, otherId, code, otherCode],
    );
    inserted = true;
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
      await codes.fill(pasted);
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
    await other.press("Space");
    await expect(
      page.getByRole("button", { name: "Subscribe (0 selected)" }),
    ).toBeDisabled();
    await section.press("Space");
    await other.press("Space");

    // The catalog can change between review and save, even when the POST succeeds.
    await db.query('UPDATE "Section" SET "retiredAt" = now() WHERE id = $1', [
      otherId,
    ]);
    const batch = page.waitForRequest("**/api/workspace/subscriptions/batch");
    await page.getByRole("button", { name: "Subscribe to 2 sections" }).click();
    expect((await batch).postDataJSON()).toEqual({
      action: "add",
      sectionIds: [id, otherId],
    });
    await expect(
      page.getByText("Added 1 new section to Life@USTC"),
    ).toBeVisible();
    await expect(page.getByText(/no longer available/)).toBeVisible();
    await expect(codes).toHaveValue(pasted);

    await db.query('UPDATE "Section" SET "retiredAt" = NULL WHERE id = $1', [
      otherId,
    ]);
    await match.click();
    await expect(section).toBeDisabled();
    await expect(other).toBeEnabled();
    const retry = page.waitForRequest("**/api/workspace/subscriptions/batch");
    await page.getByRole("button", { name: "Subscribe to 1 section" }).click();
    expect((await retry).postDataJSON()).toEqual({
      action: "add",
      sectionIds: [otherId],
    });
    await expect(codes).toHaveValue("IS3003.09");

    await next.click();
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await term.selectOption({ label: "Spring 2026" });
    await codes.fill(pasted);
    await match.click();
    await expect(section).toBeChecked();
    await expect(section).toBeDisabled();
    await expect(other).toBeChecked();
    await expect(other).toBeDisabled();
    await page.getByRole("link", { name: "Skip for now" }).click();
    await expect(next).toHaveAttribute("href", target);
    await next.click();
    await expect(page).toHaveURL(target);
  } finally {
    if (inserted) {
      await db.query(
        'DELETE FROM "Section" WHERE id = ANY($1::int[]) AND code = ANY($2::text[])',
        [
          [id, otherId],
          [code, otherCode],
        ],
      );
    }
    await db.end();
  }
});
