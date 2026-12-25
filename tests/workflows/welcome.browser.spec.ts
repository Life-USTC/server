import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";

test("welcome discards stale matches and saves only new sections before returning to the original page", async ({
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
    const schedule = page.getByRole("link", {
      name: `Schedule for ${code} (opens in a new tab)`,
    });
    await expect(schedule).toHaveAttribute(
      "href",
      `/catalog/sections/${id + 2}#schedule`,
    );
    await expect(page.getByText("Did you mean IS3003.01?")).toBeVisible();
    await term.selectOption({ label: "Fall 2025" });
    await expect(section).toHaveCount(0);
    await expect(schedule).toHaveCount(0);
    await term.selectOption({ label: "Spring 2026" });
    await match.click();
    await section.press("Space");
    await other.press("Space");
    await expect(
      page.getByRole("button", { name: "Save (0 selected)" }),
    ).toBeDisabled();
    await section.press("Space");
    await other.press("Space");

    // The catalog can change between review and save, even when the POST succeeds.
    await db.query('UPDATE "Section" SET "retiredAt" = now() WHERE id = $1', [
      otherId,
    ]);
    const batch = page.waitForRequest("**/api/workspace/subscriptions/batch");
    await page.getByRole("button", { name: "Save 2 sections" }).click();
    expect((await batch).postDataJSON()).toEqual({
      action: "add",
      sectionIds: [id, otherId],
    });
    await expect(
      page.getByText("Saved 1 section to your schedule"),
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
    await page.getByRole("button", { name: "Save 1 section" }).click();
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

test.describe("welcome profile", () => {
  test.use({ locale: "en-US" });

  const pictures = [
    "/images/mobile-app/app-icon.png",
    "/images/ustc_favicon.png",
  ];
  const callback = encodeURIComponent(
    "/catalog/sections/9902001?view=table#schedule",
  );
  const subscriptions = `/account/welcome?step=subscriptions&callbackUrl=${callback}`;
  const photo = "public/images/icon.png";
  let db: Client;
  let userId: string;
  let created = false;

  test.beforeEach(async ({ page }) => {
    created = false;
    const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
    userId = crypto.randomUUID();
    const email = `${userId}@debug.local`;
    const password = crypto.randomUUID();
    db = new Client({ connectionString });
    await db.connect();
    await db.query(
      `WITH actor AS (
         INSERT INTO "User" (id, name, image, "profilePictures", email, "emailVerified", "updatedAt")
         VALUES ($1, 'New student', $2, $3, $4, true, now())
         RETURNING id
       )
       INSERT INTO "Account" (id, "userId", type, provider, issuer, "providerAccountId", "updatedAt", password)
       SELECT id, id, 'credential', 'credential', 'local:credential', id, now(), $5 FROM actor`,
      [userId, pictures[0], pictures, email, await hashPassword(password)],
    );
    created = true;
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email, password },
      }),
    ).toBeOK();
    await page.goto(`/account/welcome?step=profile&callbackUrl=${callback}`);
    await expect(
      page.getByText("Choose a photo", { exact: true }),
    ).toBeVisible();
  });

  test.afterEach(async () => {
    try {
      if (created) await db.query('DELETE FROM "User" WHERE id = $1', [userId]);
    } finally {
      await db?.end();
    }
  });

  test("the linked profile refresh confirms once and preserves the return path", async ({
    page,
  }) => {
    await db.query(
      `INSERT INTO "Account" (id, "userId", provider, issuer, "providerAccountId", "updatedAt")
       VALUES ($1, $2, 'github', 'https://github.com', $2, now())`,
      [crypto.randomUUID(), userId],
    );
    const path = `/account/welcome?callbackUrl=${callback}`;
    await page.goto(`${path}&oauthRefreshed=1`);
    const notices = page.getByRole("region", { name: "Notifications" });
    const message =
      "Your details are up to date. Review your photo to continue.";
    await expect(notices).toContainText(message);
    await expect(page.getByRole("main")).not.toContainText(message);
    await expect(page).toHaveURL(path);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Refresh from GitHub" }),
    ).toBeVisible();
    await expect(notices).toHaveCount(0);
  });

  test("remove a pending file and keep the saved picture through a profile retry", async ({
    page,
  }) => {
    const name = page.getByRole("textbox", { name: "Nickname" });
    const username = page.getByRole("textbox", { name: /^ID/ });
    const file = page.getByLabel(/^(Choose a photo|Change photo)$/);
    const other = page.getByRole("radio", { name: "Avatar option 2" });
    const next = page.getByRole("button", { name: "Continue", exact: true });
    const avatar = page.getByRole("img", {
      name: "Profile Picture",
      exact: true,
    });
    await name.fill("River");
    await username.fill("id");
    await other.press("Space");
    await file.setInputFiles(photo);
    await expect(other).not.toBeChecked();
    await expect(avatar).toHaveAttribute("src", /^blob:/);
    await page.getByRole("button", { name: "Remove file" }).press("Enter");
    await expect(file).toBeFocused();
    await expect(file).toHaveValue("");
    await expect(other).toBeChecked();
    await expect(avatar).toHaveAttribute("src", pictures[1]);

    await file.setInputFiles(photo);
    await other.click();
    await expect(file).toHaveValue("");
    await expect(avatar).toHaveAttribute("src", pictures[1]);
    await next.click();
    await expect(page.getByText(/“id” is reserved/)).toBeVisible();
    await expect(name).toHaveValue("River");
    await expect(username).toHaveValue("id");
    await expect(other).toBeChecked();
    const validId = `user-${userId.slice(0, 12)}`;
    await username.fill(validId);
    await expect(page.getByText(/“id” is reserved/)).toHaveCount(0);
    await next.click();
    await expect(page).toHaveURL(subscriptions);
    const profile = await page.request.get("/api/account/profile");
    await expect(profile).toBeOK();
    expect(await profile.json()).toMatchObject({
      name: "River",
      username: validId,
      image: pictures[1],
    });
  });

  test("keep a valid photo after a rejected replacement and serve the saved WebP", async ({
    page,
    request,
  }) => {
    const file = page.getByLabel(/^(Choose a photo|Change photo)$/);
    await page
      .getByRole("textbox", { name: /^ID/ })
      .fill(`photo-${userId.slice(0, 12)}`);
    await page.getByRole("radio", { name: "Avatar option 2" }).click();
    await file.setInputFiles(photo);
    await file.setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Notes"),
    });
    await expect(
      page.getByText("Choose a valid JPG, PNG, WebP, or AVIF image."),
    ).toBeVisible();
    await expect(page.getByText("icon.png", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(subscriptions);

    const profile = await page.request.get("/api/account/profile");
    await expect(profile).toBeOK();
    const { image } = await profile.json();
    expect(image).toMatch(
      new RegExp(`^/media/avatars/${userId}/[0-9a-f-]+\\.webp$`),
    );
    const stored = await db.query(
      'SELECT image, "profilePictures" FROM "User" WHERE id = $1',
      [userId],
    );
    expect(stored.rows).toEqual([
      { image, profilePictures: [...pictures, image] },
    ]);
    const response = await request.get(image);
    await expect(response).toBeOK();
    expect(response.headers()["content-type"]).toBe("image/webp");
    expect(response.headers()["cache-control"]).toContain("no-store");
    await page.goto(image);
    await expect(page.getByRole("img")).toHaveJSProperty("naturalWidth", 256);
    await expect(page.getByRole("img")).toHaveJSProperty("naturalHeight", 256);

    await db.query(
      'UPDATE "User" SET image = $2, "profilePictures" = $3 WHERE id = $1',
      [userId, pictures[0], pictures],
    );
    expect((await request.get(image)).status()).toBe(404);
    expect((await page.request.get(image)).status()).toBe(404);
  });
});
