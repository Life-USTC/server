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
      "**/api/workspace/young-notifications/*/read",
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
    expect(oldBookmark.status()).toBe(303);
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
      main.getByRole("heading", { name: "Activity favorites" }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Student theater performance" }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Personal calendar" }),
    ).toHaveCount(0);
    const navigation = page.locator("[data-shell-navigation]:visible");
    const menu = page.locator("[data-topbar-menu]");
    if (
      (await menu.isVisible()) &&
      (await menu.getAttribute("aria-expanded")) !== "true"
    )
      await menu.click();
    const sidebarInbox = navigation.getByRole("link", {
      name: "Notifications",
      exact: true,
    });
    await expect(sidebarInbox).toHaveAttribute(
      "href",
      "/workspace/notifications",
    );
    await sidebarInbox.click();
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
