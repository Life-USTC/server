import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const catalog = "/catalog/young-events";
const activities = "/activities";

test.describe("Young series and standalone events", () => {
  test.use({ locale: "zh-CN", timezoneId: "America/Los_Angeles" });

  test("visitors filter by type, choose a session and return to its series", async ({
    page,
  }) => {
    const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
    const db = new Client({ connectionString });
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const [series, morning, evening, standalone] = ids;
    const term = `校园采风${series.slice(0, 8)}`;
    const name = `${term}系列`;
    const sameTitle = `${term}夜景`;
    await db.connect();
    try {
      // The school uses code 0 for both sessions and standalone events.
      await db.query(
        `INSERT INTO "YoungEvent" ("youngId", name, "categoryCode", category, "isActive", "requiresSignup",
           status, "signupStatusCode", "activityStatusCode", "appliedCount", "applyStartAt", "applyEndAt",
           "startAt", "endAt", location, "rawJson")
         VALUES
           ($1, $5, '1', '系列项目', true, true, '报名中', '26', NULL, 0, NULL, NULL,
            '2026-12-17 01:00', '2026-12-23 10:00', NULL, '{}'),
           ($2, $6, '0', NULL, false, true, '学时公示中', NULL, '30', 12, NULL, NULL,
            '2026-12-17 01:00', '2026-12-17 03:00', '礼堂',
            jsonb_build_object('pid', $1::text, 'publicEndTime', '2026-12-20 12:05:00')),
           ($3, $7, '0', '单次项目', true, true, '报名中', '26', NULL, 8,
            '2026-12-20 04:02', '2026-12-20 04:30', '2026-12-23 08:00', '2026-12-23 10:00',
            '图书馆', jsonb_build_object('pid', $1::text)),
           ($4, $7, '0', '单次项目', true, false, NULL, NULL, NULL, NULL, NULL, NULL,
            '2026-12-25 01:00', '2026-12-25 03:00', '体育馆', '{}')`,
        [...ids, name, `${term}晨光`, sameTitle],
      );
      await page.clock.install({ time: new Date("2026-12-20T12:00:00+08:00") });
      const list = `${catalog}?search=${encodeURIComponent(term)}`;
      await page.goto(list);
      const main = page.getByRole("main");
      const rows = main.getByRole("row").or(main.getByRole("listitem"));
      const [overview, early, late, single] = ids.map((id) =>
        rows.filter({ has: page.locator(`a[href="${activities}/${id}"]`) }),
      );
      await expect(overview).toContainText("系列活动 · 2 场");
      await expect(overview).toContainText("进行中");
      await expect(overview).not.toContainText("报名中");
      await expect(early).toContainText("学时公示中");
      for (const session of [early, late]) {
        await expect(session).toContainText("系列场次");
        await expect(session).toContainText(`所属系列 · ${name}`);
      }
      await expect(single).toContainText("单次活动");
      await expect(single).not.toContainText("所属系列");

      await page.goto(`${list}&category=系列项目`);
      await expect(early.or(late).or(single)).toHaveCount(0);
      await overview
        .getByRole("link", { name: new RegExp(`^${name}`) })
        .click();
      const detail = page.getByRole("dialog").locator("a[data-activity-page]");
      await expect(detail).toHaveAttribute("href", `${activities}/${series}`);
      await detail.click();
      await expect(
        main.getByRole("figure", { name: "系列时间线" }),
      ).toContainText("系列开始");
      await expect(
        main.getByText(/^(报名时间|名额|报名时间待确认)$/),
      ).toHaveCount(0);
      await expect(
        main.getByRole("link", { name: "查看官方活动" }),
      ).toBeVisible();
      await main.getByRole("link", { name: "查看场次 · 2 场" }).click();
      await expect(
        main.getByRole("heading", { name: /场次安排/ }),
      ).toBeInViewport();
      const sessions = main.getByRole("link", { name: new RegExp(`^${term}`) });
      await expect(sessions).toHaveText([
        /晨光.*学时公示中.*2026年12月17日 09:00–11:00.*礼堂.*公示截止.*12月20日 12:05/s,
        /夜景.*报名未开始.*2026年12月23日 16:00–18:00.*图书馆.*开始报名.*12月20日 12:02/s,
      ]);
      await page.clock.fastForward(5 * 60_000);
      await expect(sessions.first()).toContainText("公示已结束");
      await expect(sessions.first()).not.toContainText("公示截止");
      await expect(sessions.last()).toHaveText(
        /报名中.*报名截止.*12月20日 12:30/s,
      );

      await sessions.last().click();
      await detail.click();
      await expect(page).toHaveURL(`${activities}/${evening}`);
      await expect(main.getByText("系列场次", { exact: true })).toBeVisible();
      await expect(
        main.getByRole("figure", { name: "本场时间线" }),
      ).toContainText("本场开始");
      await expect(main.getByRole("link", { name: "前往报名" })).toBeVisible();
      await main.getByRole("link", { name, exact: true }).click();
      await detail.click();
      await expect(page).toHaveURL(`${activities}/${series}`);
      await page.clock.fastForward(25 * 60_000);
      await expect(sessions.last()).toContainText("报名已结束");
      await expect(sessions.last()).not.toContainText("报名截止");
      await sessions.first().click();
      await detail.click();
      await expect(page).toHaveURL(`${activities}/${morning}`);
      await expect(main.getByText("公示已结束", { exact: true })).toBeVisible();

      await page.goto(`${list}&category=系列场次`);
      await expect(early).toContainText("公示已结束");
      await expect(late).toContainText("报名已结束");
      await expect(overview.or(single)).toHaveCount(0);
      await page.goto(
        `${list}&category=系列场次&category=单次项目&active=true`,
      );
      await expect(late.or(single)).toHaveCount(2);
      await expect(overview.or(early)).toHaveCount(0);
      await page.goto(`${list}&category=单次项目`);
      await expect(overview.or(early).or(late)).toHaveCount(0);
      await single
        .getByRole("link", { name: new RegExp(`^${sameTitle}`) })
        .click();
      await detail.click();
      await expect(page).toHaveURL(`${activities}/${standalone}`);
      await expect(
        main.getByRole("figure", { name: "活动时间线" }),
      ).toBeVisible();
      await expect(main.getByText(/所属系列|场次安排/)).toHaveCount(0);
    } finally {
      await db.query(
        'DELETE FROM "YoungEvent" WHERE "youngId" = ANY($1::text[])',
        [ids],
      );
      await db.end();
    }
  });
});

test("incomplete Young series do not invent sessions or parent links", async ({
  page,
}) => {
  const main = page.getByRole("main");
  await page.goto(`${catalog}/dev-young-legacy-module-label`);
  await expect(main.getByText("Event series", { exact: true })).toBeVisible();
  await expect(main.getByText(/No sessions are listed yet/)).toBeVisible();
  await expect(main.getByRole("link", { name: /View sessions/ })).toHaveCount(
    0,
  );
  await expect(
    main.getByRole("link", { name: "View official activity" }),
  ).toBeVisible();
  for (const suffix of ["orphan", "nonparent"]) {
    await page.goto(`${catalog}/dev-scenario-young-series-${suffix}`);
    await expect(
      main.getByText("Series session", { exact: true }),
    ).toBeVisible();
    await expect(main.getByText(/Part of/)).toHaveCount(0);
    await expect(main.getByRole("heading", { name: /Sessions/ })).toHaveCount(
      0,
    );
  }
});
