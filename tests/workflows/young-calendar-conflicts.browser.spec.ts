import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("retry a personal conflict check without reloading the activity calendar", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const choir = randomUUID();
  const ids = [choir, randomUUID(), randomUUID()];
  // Give each run its own public calendar cache entry for the seeded events.
  const activityLevel = `conflict-${choir}`;
  const path = `/catalog/young-events/calendar?view=day&date=2026-05-10&module=z&activityLevel=${activityLevel}`;
  const calendar = "/api/workspace/calendar/events";
  const reads: string[] = [];
  let documents = 0;
  let bootstraps = 0;
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === calendar) reads.push(url.search);
    if (url.pathname === "/_internal/shell-bootstrap") bootstraps++;
    if (request.resourceType() === "document") documents++;
  });

  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "startAt", "endAt", "applyStartAt",
          "applyEndAt", "isActive", "rawJson", module, "moduleCode", "categoryCode", "formCode", places, "activityLevel")
       SELECT id, title, starts::timestamp, ends::timestamp,
          '2026-05-09 00:00', '2026-05-10 00:10', true, '{}', '智', 'z', '0', '0',
          CASE WHEN id = $2 THEN $4::jsonb END, $5
       FROM (VALUES
          ($1, 'Choir rehearsal', '2026-05-10 09:00', '2026-05-10 10:00'),
          ($2, 'Photo workshop', '2026-05-10 09:15', '2026-05-10 10:45'),
          ($3, 'Museum tour', '2026-05-10 10:00', '2026-05-10 11:00')
       ) AS activities(id, title, starts, ends)`,
      [
        ...ids,
        JSON.stringify([
          { placeSt: "2026-05-10 17:15:00", placeEt: "2026-05-10 17:30:00" },
          { placeSt: "2026-05-10 18:00:00", placeEt: "2026-05-10 18:45:00" },
        ]),
        activityLevel,
      ],
    );
    await expect(
      await page.request.put(
        `/api/workspace/young-event-subscriptions/${choir}`,
        {
          data: { subscribed: true },
        },
      ),
    ).toBeOK();

    const main = page.getByRole("main");
    const photo = main
      .getByRole("link", { name: /Photo workshop/ })
      .and(page.locator(`a[href="/catalog/young-events/${ids[1]}"]`));
    const warning = "Time conflict";
    const retry = main.getByRole("button", { name: "Retry", exact: true });
    const hold = Promise.withResolvers<void>();
    await page.route(
      (url) => url.pathname === calendar,
      async (route) => {
        await hold.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await Promise.all([
        page.waitForRequest(
          (request) => new URL(request.url()).pathname === calendar,
        ),
        page.goto(path, { waitUntil: "domcontentloaded" }),
      ]);
      await expect(photo).toBeVisible();
      await expect(main.getByText("Checking your calendar…")).toBeVisible();
      await page.context().setOffline(true);
      hold.resolve();
      await expect(retry).toBeVisible();
      await expect(
        main.getByText("Couldn’t check your calendar."),
      ).toBeVisible();
      await expect(main.getByText(warning)).toHaveCount(0);
    } finally {
      hold.resolve();
      await page.context().setOffline(false);
    }

    await retry.press("Enter");
    await expect(photo).toContainText(warning);
    await expect(main.getByText("Photo workshop", { exact: true })).toHaveCount(
      1,
    );
    await expect(
      main.getByRole("link", { name: /Choir rehearsal/ }),
    ).not.toContainText(warning);
    await expect(
      main.getByRole("link", { name: /Museum tour/ }),
    ).not.toContainText(warning);
    await expect(retry).toHaveCount(0);
    await expect(
      main
        .getByRole("status")
        .filter({ hasText: "Checked against your calendar" }),
    ).toBeFocused();
    await expect(page).toHaveURL(path);
    expect(reads).toHaveLength(2);
    expect(reads[0]).toBe(reads[1]);
    expect([documents, bootstraps]).toEqual([1, 1]);

    await page.goto(`${path}&timeBasis=registration`);
    await expect(photo).toBeVisible();
    await expect(main.getByText(warning)).toHaveCount(0);
    expect(reads).toHaveLength(2);

    await page.goto(path.replace("view=day", "view=month"));
    await expect(photo.filter({ hasText: "17:15" })).toContainText(warning);
    await expect(photo.filter({ hasText: "18:00" })).not.toContainText(warning);
    expect(reads).toHaveLength(3);

    await main.getByRole("link", { name: /Monday, May 11/ }).click();
    await expect(
      main.getByRole("heading", { name: "Monday, May 11" }),
    ).toBeVisible();
    await expect(photo).toHaveCount(0);
    await main.getByRole("link", { name: /Sunday, May 10/ }).click();
    await expect(photo.filter({ hasText: "17:15" })).toContainText(warning);
    expect(reads).toHaveLength(3);

    const week = Promise.withResolvers<void>();
    await page.route(
      (url) => url.pathname === calendar,
      async (route) => {
        await week.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await page.goto(path.replace("view=day", "view=week"), {
        waitUntil: "domcontentloaded",
      });
      await expect(main.getByText("Checking your calendar…")).toBeVisible();
      await photo.focus();
      await expect(photo).toBeFocused();
    } finally {
      week.resolve();
    }
    await expect(photo).toContainText(warning);
    await expect(photo).toBeFocused();
  } finally {
    try {
      await db.query(
        'DELETE FROM "YoungNotification" WHERE "youngId" = ANY($1)',
        [ids],
      );
      await db.query(
        'DELETE FROM "UserYoungEventSubscription" WHERE "youngId" = ANY($1)',
        [ids],
      );
      await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = ANY($1)', [
        ids,
      ]);
    } finally {
      await db.end();
    }
  }
});
