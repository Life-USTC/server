import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("order concrete sessions before pagination and only offer open signups with a deadline", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const key = crypto.randomUUID().replaceAll("-", "");
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId",name,"isActive","rawJson","startAt","applyStartAt","applyEndAt","requiresSignup","signupStatusCode","categoryCode")
 SELECT $1||n,$1||' '||n,true,jsonb_build_object('pid',CASE WHEN n=2 THEN $1||'1' END),now()+make_interval(days=>10-n),now()-interval '1 day',
 CASE WHEN n=5 THEN NULL ELSE now()+make_interval(hours=>CASE WHEN n=0 THEN -24 ELSE n END) END,true,'26',
 CASE WHEN n=1 THEN '1' ELSE '0' END FROM generate_series(0,5)n`,
      [key],
    );
    const url = "/catalog/young-events?search=" + key;
    await page.goto(url + "&order=closing");
    const links = page.locator(
      'main a[href^="/activities/' + key + '"]:visible',
    );
    await expect(links).toHaveCount(3);
    await expect(links).toContainText([2, 3, 4].map((n) => key + " " + n));
    await links.first().click();
    const detail = page.getByRole("dialog").locator("a[data-activity-page]");
    await expect(detail).toHaveAttribute("href", "/activities/" + key + "2");
    await detail.click();
    await expect(page).toHaveURL(new RegExp("/activities/" + key + "2"));
    await page.goBack();
    await expect(page).toHaveURL(/order=closing/);
    await page
      .getByRole("link", { name: "Starting soon", exact: true })
      .click();
    await expect(links).toHaveCount(5);
    await expect(links).toContainText(
      [5, 4, 3, 2, 0].map((n) => key + " " + n),
    );
    await page.getByRole("link", { name: "This week", exact: true }).click();
    await expect(page).toHaveURL(/order=week/);
    await expect(
      page.getByRole("link", { name: "Default order" }),
    ).toBeVisible();
  } finally {
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId" LIKE $1', [
      key + "%",
    ]);
    await db.end();
  }
});

test("empty schedule links directly to bulk saving and never hides personal todos", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  for (const tab of ["calendar", "homeworks", "exams"]) {
    await page.goto("/workspace/" + tab);
    const setup = page.getByRole("link", { name: "Save sections in bulk" });
    await expect(setup).toHaveAttribute(
      "href",
      "/catalog/sections?list=saved#bulk-" + tab,
    );
    await setup.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});
