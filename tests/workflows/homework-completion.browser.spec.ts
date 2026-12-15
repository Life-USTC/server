import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";

declare global {
  interface Window {
    workflowShellReady: Promise<void>;
  }
}

test("a suspended student can complete and reopen their own homework across both pages", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const studentId = crypto.randomUUID();
  const otherOwnerId = crypto.randomUUID();
  const homeworkId = crypto.randomUUID();
  const email = `${studentId}@debug.local`;
  const password = crypto.randomUUID();
  const title = `Lab report ${homeworkId}`;
  const suspensionReason = "Homework completion fixture";
  const sectionJwId = 9902002;
  const completionPath = `/api/workspace/homeworks/${homeworkId}/completion`;
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const {
      rows: [section],
    } = await db.query<{ id: number }>(
      'SELECT id FROM "Section" WHERE "jwId" = $1',
      [sectionJwId],
    );
    expect(section).toBeDefined();
    await db.query(
      `INSERT INTO "User" (id, name, username, email, "emailVerified", "updatedAt")
       VALUES ($1, 'Suspended student', $2, $3, true, now()),
              ($4, 'Other homework owner', NULL, $5, true, now())`,
      [
        studentId,
        `hw${studentId.replaceAll("-", "").slice(0, 18)}`,
        email,
        otherOwnerId,
        `${otherOwnerId}@debug.local`,
      ],
    );
    await db.query(
      `INSERT INTO "Account" (id, "userId", type, provider, issuer, "providerAccountId", "updatedAt", password)
       VALUES ($1, $1, 'credential', 'credential', 'local:credential', $1, now(), $2)`,
      [studentId, await hashPassword(password)],
    );
    await db.query(
      'INSERT INTO "UserSuspension" (id, "userId", reason) VALUES ($1, $2, $3)',
      [crypto.randomUUID(), studentId, suspensionReason],
    );
    await db.query(
      'INSERT INTO "UserSectionSubscription" ("userId", "sectionId") VALUES ($1, $2)',
      [studentId, section.id],
    );
    await db.query(
      `INSERT INTO "Homework" (id, "sectionId", title, "publishedAt", "submissionDueAt", "updatedAt", "createdById")
       VALUES ($1, $2, $3, now(), now() + interval '5 days', now(), $4)`,
      [homeworkId, section.id, title, otherOwnerId],
    );
    await db.query(
      `INSERT INTO "HomeworkCompletion" ("userId", "homeworkId", "completedAt")
       VALUES ($1, $2, TIMESTAMP '2026-05-01 01:23:45.678')`,
      [otherOwnerId, homeworkId],
    );

    const readState = async () => {
      const { rows } = await db.query<{
        homework: Record<string, unknown>;
        completions: { userId: string; completedAt: string }[];
      }>(
        `SELECT to_jsonb(homework) AS homework,
                ARRAY(SELECT to_jsonb(completion)
                      FROM "HomeworkCompletion" completion
                      WHERE completion."homeworkId" = homework.id) AS completions
         FROM "Homework" homework WHERE homework.id = $1`,
        [homeworkId],
      );
      expect(rows).toHaveLength(1);
      return rows[0];
    };
    const initial = await readState();
    expect(initial.completions).toMatchObject([{ userId: otherOwnerId }]);
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email, password },
      }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();

    // The title button is visible in SSR before its click handler is attached.
    await page.addInitScript(() => {
      window.workflowShellReady = new Promise<void>((resolve) => {
        document.addEventListener("life:topbar-ready", () => resolve(), {
          once: true,
        });
      });
    });
    await page.goto("/workspace/homeworks");
    await page.evaluate(() => window.workflowShellReady);
    await expect(
      page.getByText(
        "Your account is suspended and cannot create or edit homework.",
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add homework" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: title, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: title, exact: true });
    await expect(dialog).toBeVisible();
    const toggleCompletion = async (name: string) => {
      const [saved] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "PUT" &&
            new URL(response.url()).pathname === completionPath,
        ),
        dialog.getByRole("button", { name, exact: true }).click(),
      ]);
      expect(saved.ok()).toBe(true);
    };

    await toggleCompletion("Mark as complete");
    await expect(
      dialog.getByRole("button", { name: "Mark as incomplete", exact: true }),
    ).toBeEnabled();
    const completed = await readState();
    expect(completed.homework).toEqual(initial.homework);
    expect(completed.completions).toHaveLength(2);
    expect(completed.completions).toEqual(
      expect.arrayContaining([
        initial.completions[0],
        expect.objectContaining({
          userId: studentId,
          completedAt: expect.any(String),
        }),
      ]),
    );

    await dialog.getByRole("link", { name: "Open full details" }).click();
    await expect(page).toHaveURL(
      new RegExp(
        `/catalog/sections/${sectionJwId}\\?homeworkId=${homeworkId}$`,
      ),
    );
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "More details" }),
    ).toHaveCount(0);
    await toggleCompletion("Mark as incomplete");
    await expect(
      dialog.getByRole("button", { name: "Mark as complete", exact: true }),
    ).toBeEnabled();
    const rejected = await page.request.patch(
      `/api/community/section-homeworks/${homeworkId}`,
      { data: { title: "Suspended edit attempt" } },
    );
    expect(rejected.status()).toBe(403);
    expect(await rejected.json()).toMatchObject({
      error: "Suspended",
      reason: suspensionReason,
    });
    expect(await readState()).toEqual(initial);
  } finally {
    try {
      await db.query('DELETE FROM "Homework" WHERE id = $1', [homeworkId]);
      await db.query('DELETE FROM "User" WHERE id IN ($1, $2)', [
        studentId,
        otherOwnerId,
      ]);
    } finally {
      await db.end();
    }
  }
});
