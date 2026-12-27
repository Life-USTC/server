import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

test("Young status filters use the visible phase before paging, including sessions and organizer lists", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const prefix = randomUUID();
  const keyword = `绘画${prefix.slice(0, 8)}`;
  const catalog = "/catalog/young-events";
  const activities = "/activities";
  const organizer =
    "/catalog/young-organizers/school%3Afixture-young-organizer-a";
  await db.connect();
  try {
    // Over a page of non-matches with the same raw status precede 22 open sessions.
    await db.query(
      `WITH clock AS (SELECT now() AT TIME ZONE 'UTC' AS t)
      INSERT INTO "YoungEvent" ("youngId", name, "categoryCode", "isActive", "requiresSignup",
        status, "signupStatusCode", "startAt", "endAt", "applyStartAt", "applyEndAt", "departmentId", "rawJson")
      SELECT $1::text || '-' || lpad(i::text,3,'0'), $2::text || ' ' || i, '0', true, true,
        '报名中', '26', t + interval '10 days', t + interval '11 days',
        t + CASE WHEN i<=130 THEN interval '2 days' ELSE interval '-1 day' END,
        t + interval '5 days', 'fixture-young-organizer-a', jsonb_build_object('pid',$1::text || '-series')
      FROM clock, generate_series(1,152) i`,
      [prefix, keyword],
    );
    await db.query(
      `WITH clock AS (SELECT now() AT TIME ZONE 'UTC' AS t)
      INSERT INTO "YoungEvent" ("youngId", name, "categoryCode", "isActive", "requiresSignup",
        status, "signupStatusCode", "startAt", "endAt", "applyStartAt", "applyEndAt", "departmentId", "rawJson")
      SELECT $1::text || '-series', $2::text || '总览','1',true,true,'报名中','26',
        t + interval '9 days', t + interval '12 days',NULL,NULL,'fixture-young-organizer-a','{}'::jsonb FROM clock
      UNION ALL SELECT $1::text || '-live', $2::text || '展览','0',true,true,'报名中','26',
        t - interval '1 day',t + interval '1 day', t - interval '2 days',t + interval '12 hours',
        'fixture-young-organizer-a','{}'::jsonb FROM clock
      UNION ALL SELECT $1::text || '-notice', $2::text || '公示','0',false,true,'学时公示中',NULL,
        t - interval '3 days',t - interval '2 days',NULL,NULL,NULL,
        jsonb_build_object('publicEndTime','2020-01-01 10:00:00') FROM clock
      UNION ALL SELECT $1::text || '-unknown', $2::text || '未定','0',true,true,'报名中','26',
        NULL,NULL,NULL,NULL,NULL,'{}'::jsonb`,
      [prefix, keyword],
    );

    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", status,
        "activityStatusCode", "sourceMissing", "endAt", "rawJson")
      SELECT $1::text || '-' || suffix, $2::text || suffix, false, label, code, missing,
        CASE WHEN finished THEN now() AT TIME ZONE 'UTC' - interval '1 day' END, '{}'
      FROM (VALUES
        ('missing', '报名中', NULL, true, true),
        ('approved', NULL, '34', false, true),
        ('ended', '报名中', NULL, false, true),
        ('canceled', '活动取消', NULL, false, false)
      ) AS records(suffix, label, code, missing, finished)`,
      [prefix, keyword],
    );

    await page.clock.install();
    const main = page.getByRole("main");
    const results = main.getByRole("link", { name: new RegExp(`^${keyword}`) });
    const search = new URLSearchParams({
      search: keyword,
      status: "报名中",
      category: "系列场次",
    });
    await page.goto(`${catalog}?${search}`);
    await expect(results.first()).toHaveAttribute(
      "href",
      `${activities}/${prefix}-131`,
    );
    await expect(results.nth(19)).toHaveAttribute(
      "href",
      `${activities}/${prefix}-150`,
    );
    await page.goto(`${catalog}?${search}&page=2`);
    await expect(results).toHaveCount(2);
    await expect(results.first()).toHaveAttribute(
      "href",
      `${activities}/${prefix}-151`,
    );
    await expect(results.last()).toHaveAttribute(
      "href",
      `${activities}/${prefix}-152`,
    );

    search.delete("category");
    for (const [status, suffix] of [
      ["未开始", "series"],
      ["进行中", "live"],
      ["报名时间待确认", "unknown"],
      ["公示已结束", "notice"],
      ["来源暂缺", "missing"],
      ["学时审核通过", "approved"],
      ["已结束", "ended"],
      ["活动取消", "canceled"],
    ]) {
      search.set("status", status);
      await page.goto(`${catalog}?${search}`);
      await expect(results).toHaveCount(1);
      await expect(results).toHaveAttribute(
        "href",
        `${activities}/${prefix}-${suffix}`,
      );
      await expect(
        main.getByText(status, { exact: true }).filter({ visible: true }),
      ).toHaveCount(1);
    }

    search.set("status", "进行");
    search.set("active", "true");
    await page.goto(`${organizer}?${search}`);
    await expect(results).toHaveCount(1);
    await expect(results).toHaveAttribute(
      "href",
      `${activities}/${prefix}-live`,
    );
    await results.click();
    await page.getByRole("dialog").locator("a[data-activity-page]").click();
    await expect(
      main.getByRole("heading", { name: `${keyword}展览` }),
    ).toBeVisible();
    await expect(main.getByText("进行中", { exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: "前往报名" })).toBeVisible();

    search.set("status", "registration open");
    const english = await page.request.get(`${catalog}?${search}`, {
      headers: { "accept-language": "en-US" },
    });
    await expect(english).toBeOK();
    const html = await english.text();
    expect(html).toContain(`href="${activities}/${prefix}-131"`);
    expect(html).not.toContain(`href="${activities}/${prefix}-001"`);
    expect(html).not.toContain(`href="${activities}/${prefix}-live"`);

    search.set("status", "报名中");
    await page.goto(`${catalog}?${search}`);
    await expect(results).toHaveCount(20);
    await page.clock.fastForward(6 * 24 * 60 * 60 * 1000);
    await expect(results).toHaveCount(0);
  } finally {
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId" LIKE $1', [
      `${prefix}-%`,
    ]);
    await db.end();
  }
});
