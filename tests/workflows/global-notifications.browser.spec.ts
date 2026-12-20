import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("the global inbox shows a specific activity change and clears its unread badge", async ({
  page,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const youngId = randomUUID();
  const favorite = `/api/workspace/young-event-subscriptions/${youngId}`;
  const guestInbox = await page.request.get("/workspace/notifications", {
    maxRedirects: 0,
  });
  expect(guestInbox.status()).toBe(303);
  expect(guestInbox.headers().location).toContain("/account/sign-in");
  await page.goto("/catalog/young-events");
  await expect(page.locator("[data-shell-inbox]")).toHaveCount(0);
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();

  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, location, "isActive", "rawJson", "startAt", "endAt")
       VALUES ($1, 'Student theater performance', 'East Auditorium', true, '{}',
               now() + interval '2 days', now() + interval '2 days 2 hours')`,
      [youngId],
    );
    await expect(
      await page.request.put(favorite, { data: { subscribed: true } }),
    ).toBeOK();
    await db.query(
      'UPDATE "YoungEvent" SET location = $2, "startAt" = "startAt" + interval \'1 hour\' WHERE "youngId" = $1',
      [youngId, "West Auditorium"],
    );

    // The normal notification refresh persists a notice when a favorite changes.
    await expect(
      await page.request.get("/api/workspace/young-notifications"),
    ).toBeOK();
    if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/catalog/young-events");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    const inbox = page.locator("[data-shell-inbox]");
    await expect(inbox).toHaveAccessibleName(/Notifications, \d+ unread/);
    await expect(inbox).toBeInViewport({ ratio: 1 });
    const beforeLabel = (await inbox.getAttribute("aria-label")) ?? "";
    const unreadBefore = Number(beforeLabel.match(/, (\d+)/)?.[1]);
    expect(unreadBefore).toBeGreaterThan(0);
    await inbox.click();

    await expect(page).toHaveURL(/\/workspace\/notifications$/);
    await expect(
      page.getByRole("heading", { name: "Notifications" }),
    ).toBeVisible();
    const notice = page.getByRole("listitem").filter({
      has: page.getByRole("link", { name: "Student theater performance" }),
    });
    await expect(notice.getByRole("link")).toHaveAttribute(
      "href",
      `/catalog/young-events/${youngId}`,
    );
    await expect(notice).toContainText(
      "Location changed from “East Auditorium” to “West Auditorium”",
    );
    await expect(notice).toContainText("Event start changed from");
    await expect(
      notice.getByText("West Auditorium", { exact: true }),
    ).toBeVisible();

    await page
      .getByRole("navigation", { name: "Filter notifications" })
      .getByRole("link", { name: "Unread" })
      .click();
    await expect(page).toHaveURL(/\/workspace\/notifications\?unread=true$/);
    const markRead = notice.getByRole("button", { name: "Mark as read" });
    await page.route(
      "**/api/workspace/notifications/*/read",
      (route) => route.abort(),
      { times: 1 },
    );
    await markRead.press("Enter");
    await expect(
      page.getByText("Couldn't mark as read. Try again."),
    ).toBeVisible();
    await expect(markRead).toBeFocused();
    await markRead.press("Enter");
    await expect(notice).toHaveCount(0);
    await expect(
      page
        .locator("main")
        .locator('[aria-current="page"]:focus, [data-record-id] h2 a:focus'),
    ).toHaveCount(1);
    await expect(inbox).toHaveAccessibleName(
      unreadBefore === 1
        ? "Notifications"
        : `Notifications, ${unreadBefore - 1} unread`,
    );

    const oldBookmark = await page.request.get(
      "/workspace/subscriptions/activities?view=notifications&unread=true&page=2",
      { maxRedirects: 0 },
    );
    expect(oldBookmark.status()).toBe(308);
    expect(oldBookmark.headers().location).toBe(
      "/workspace/notifications?unread=true&page=2",
    );
    await page.goto(
      "/workspace/subscriptions/activities?view=notifications&unread=true",
    );
    await expect(page).toHaveURL(/\/workspace\/notifications\?unread=true$/);
    await page.goto("/workspace/subscriptions/activities");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "Events", exact: true }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Student theater performance" }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Personal calendar" }),
    ).toHaveCount(0);
    await expect(page).toHaveURL(
      "/catalog/young-events?list=saved&include=organizers",
    );
    await expect(inbox).toHaveAttribute("href", "/workspace/notifications");
    await inbox.click();
    await expect(page).toHaveURL("/workspace/notifications");
  } finally {
    await db.query(
      'DELETE FROM "YoungNotification" WHERE "userId" = $1 AND "youngId" = $2',
      [user.id, youngId],
    );
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "userId" = $1 AND "youngId" = $2',
      [user.id, youngId],
    );
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = $1', [youngId]);
    await db.end();
  }
});

test("the bell includes a committed schedule change before the first inbox read", async ({
  page,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const auth = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(auth).toBeOK();
  const { user } = await auth.json();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "zh-cn" },
    }),
  ).toBeOK();
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const data = { sectionIds: [81251] };
  await db.connect();
  try {
    await db.query(`
      INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId") VALUES(81251,981251,'INBOX.01',1,1);
      INSERT INTO "ScheduleGroup"(id,"jwId",no,"limitCount","stdCount","actualPeriods","isDefault","sectionId")
        VALUES (81251,981251,1,40,35,4,true,81251);
      INSERT INTO "Schedule"(periods,date,weekday,"startTime","endTime","weekIndex","startUnit","endUnit","customPlace","sectionId","scheduleGroupId")
        SELECT 2,current_date+i*7,1,750,925,i,1,2,'原教室 1201',81251,81251 FROM generate_series(1,8)i`);
    await expect(
      await page.request.patch("/api/workspace/subscriptions", { data }),
    ).toBeOK();
    const before = await page.request.get("/_internal/shell-bootstrap");
    await expect(before).toBeOK();
    const count = (await before.json()).navigation
      .unreadActivityNotificationsCount;
    await db.query(
      `UPDATE "Schedule" SET "customPlace"='新教室 2402' WHERE "sectionId"=81251`,
    );
    await page.goto("/catalog/young-events");
    const bell = page.locator("[data-shell-inbox]");
    await expect(bell).toHaveAccessibleName(
      new RegExp(`${count + 1} 条未读消息`),
    );
    await bell.click();
    const row = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("link", { name: /INBOX\.01/ }) });
    await expect(row.getByRole("link")).toHaveAttribute(
      "href",
      "/catalog/sections/981251#schedule",
    );
    await expect(row).toContainText("课表变更");
    const bounds = await row.boundingBox();
    await row.getByText("展开全部安排").click();
    await expect(row.getByText(/原教室 1201/)).toBeVisible();
    await expect(row).toContainText("第8周");
    await expect(row).toContainText("新教室 2402");
    await expect
      .poll(async () => (await row.boundingBox())?.width)
      .toBe(bounds?.width);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBe(0);
    await row.getByText("收起安排").click();
    await row.getByRole("button", { name: "标为已读" }).click();
    await expect(row.getByRole("button")).toHaveCount(0);
    await expect(row.getByRole("link")).toBeVisible();
    const after = await page.request.get("/_internal/shell-bootstrap");
    expect(
      (await after.json()).navigation.unreadActivityNotificationsCount,
    ).toBe(count);
  } finally {
    await db.query(
      `DELETE FROM "CampusNotification" WHERE "userId"=$1 AND title LIKE '%INBOX.01%'`,
      [user.id],
    );
    await db.query(`DELETE FROM "UserSectionSubscription" WHERE "sectionId"=81251;
      DELETE FROM "Schedule" WHERE "sectionId"=81251;
      DELETE FROM "ScheduleGroup" WHERE id=81251;
      DELETE FROM "Section" WHERE id=81251`);
    await db.end();
  }
});

for (const view of ["all", "unread"]) {
  test(`the ${view} inbox and its badge share a snapshot during an acknowledgement`, async ({
    page,
  }) => {
    const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
    const db = new Client({ connectionString });
    const login = await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    });
    await expect(login).toBeOK();
    const { user } = await login.json();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();
    const baseline = await page.request.get(
      "/api/workspace/notifications?unread=true",
    );
    await expect(baseline).toBeOK();
    const before = (await baseline.json()).pagination.total;
    const ids = Array.from({ length: 21 }, () => randomUUID());
    await db.connect();
    try {
      // One unread notice is on the first page. The other is beyond the
      // first twenty rows, so the all view cannot count just those it shows.
      await db.query(
        `INSERT INTO "YoungNotification"(id,"userId",kind,title,body,"dedupeKey","createdAt","readAt")
         SELECT id,$1,'event_changed',CASE WHEN i=1 THEN 'New venue' ELSE 'Older event' END,
           'Room changed',id,now()-i*interval '1 minute',
           CASE WHEN i BETWEEN 2 AND 20 THEN now() END
         FROM unnest($2::text[]) WITH ORDINALITY AS events(id,i)`,
        [user.id, ids],
      );
      // Pause the page after it has its snapshot. Let the navigation query
      // and the other request recording the receipt complete normally.
      await db.query(`CREATE POLICY pause_inbox ON "YoungNotification"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING (CASE WHEN strpos(current_query(),'page_rows') > 0
          THEN (SELECT true FROM pg_advisory_xact_lock(2454)) ELSE true END);
        SELECT pg_advisory_lock(2454)`);
      const opening = page.goto(
        `/workspace/notifications?unread=${view === "unread"}`,
      );
      try {
        await expect
          .poll(async () => {
            const { rows } = await db.query(`SELECT EXISTS(
            SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted
              AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`);
            return rows[0].waiting;
          })
          .toBe(true);
        await expect(
          await page.request.post(
            `/api/workspace/notifications/${ids[0]}/read`,
          ),
        ).toBeOK();
      } finally {
        await db.query("SELECT pg_advisory_unlock(2454)");
      }
      await opening;
      const bell = page.locator("[data-shell-inbox]");
      const notice = page
        .getByRole("listitem")
        .filter({ has: page.getByRole("heading", { name: "New venue" }) });
      await expect(
        notice.getByRole("button", { name: "Mark as read" }),
      ).toBeVisible();
      await expect(bell).toHaveAccessibleName(
        `Notifications, ${before + 2} unread`,
      );
      await page.reload();
      await expect(bell).toHaveAccessibleName(
        `Notifications, ${before + 1} unread`,
      );
      await expect(notice).toHaveCount(view === "all" ? 1 : 0);
      await expect(
        notice.getByRole("button", { name: "Mark as read" }),
      ).toHaveCount(0);
    } finally {
      await db.query(
        'DROP POLICY IF EXISTS pause_inbox ON "YoungNotification"',
      );
      await db.query(
        'DELETE FROM "YoungNotification" WHERE id=ANY($1::text[])',
        [ids],
      );
      await db.end();
    }
  });
}
