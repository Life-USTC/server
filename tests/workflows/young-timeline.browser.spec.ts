import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN", timezoneId: "America/Los_Angeles" });

test("a live activity keeps one badge while registration and the timeline advance", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = randomUUID();
  const title = `跨年摄影征集 ${id.slice(0, 8)}`;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "requiresSignup",
         status, "signupStatusCode", "applyStartAt", "applyEndAt", "startAt", "endAt", "rawJson")
       VALUES ($1, $2, true, true, '报名中', '26', '2026-12-31 15:00',
         '2026-12-31 16:20', '2026-12-31 16:00', '2026-12-31 17:00', '{}')`,
      [id, title],
    );
    await page.clock.install({ time: new Date("2026-12-31T22:58:00+08:00") });
    await page.goto(
      `/catalog/young-events?search=${encodeURIComponent(title)}`,
    );
    const main = page.getByRole("main");
    const link = page.getByRole("link", { name: new RegExp(`^${title}`) });
    const row = main
      .getByRole("row")
      .or(main.getByRole("listitem"))
      .filter({ has: link });
    const rowStatus = row.getByText(/^(报名未开始|未开始|进行中|报名中)$/);
    await expect(rowStatus).toHaveText(["报名未开始"]);
    await page.clock.fastForward(2 * 60_000);
    await expect(rowStatus).toHaveText(["报名中"]);
    await page.clock.fastForward(65 * 60_000);
    await expect(rowStatus).toHaveText(["进行中"]);
    await link.click();
    await page.getByRole("dialog").locator("a[data-activity-page]").click();
    const timeline = main.getByRole("figure", { name: "活动时间线" });
    const steps = timeline.getByRole("listitem");
    await expect(steps).toHaveText([
      /开始报名.*2026.*12-31.*23:00/s,
      /活动开始.*2027.*01-01.*00:00/s,
      /报名截止.*2027.*01-01.*00:20/s,
      /活动结束.*2027.*01-01.*01:00/s,
    ]);
    const badge = main.getByText(/^(进行中|报名中|报名已结束|已结束)$/);
    await expect(badge).toHaveText(["进行中"]);
    const register = main.getByRole("link", { name: "前往报名" });
    await expect(register).toHaveAttribute("href", "https://young.ustc.edu.cn");

    const marker = timeline.locator('time[aria-current="time"]');
    await expect(marker).toContainText("现在");
    const [start, close, dot] = await Promise.all([
      steps.nth(1).boundingBox(),
      steps.nth(2).boundingBox(),
      marker.boundingBox(),
    ]);
    if (!start || !close || !dot)
      throw new Error("Expected a visible timeline");
    expect(Math.abs(dot.y + dot.height / 2 - start.y)).toBeLessThan(1);
    const x = dot.x + dot.width / 2;
    expect(x).toBeGreaterThan(start.x + start.width / 2);
    expect(x).toBeLessThan(close.x);

    await page.clock.fastForward(10 * 60_000);
    await expect(marker).toContainText("00:15");
    expect((await marker.boundingBox())?.x).toBeGreaterThan(close.x);
    await page.clock.fastForward(5 * 60_000);
    await expect(register).toHaveCount(0);
    await expect(badge).toHaveText(["进行中"]);
    await page.clock.fastForward(40 * 60_000);
    await expect(badge).toHaveText(["已结束"]);
  } finally {
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = $1', [id]);
    await db.end();
  }
});

test("a credit notice uses only published times and groups simultaneous milestones", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "requiresSignup", status,
         "activityStatusCode", "applyEndAt", "startAt", "endAt", "updatedAtUpstream", "sourceMissing", "rawJson")
       SELECT id, '作品展', false, true, label, code, '2026-12-18 02:00',
         '2026-12-18 02:00', '2026-12-18 04:00', '2026-12-19 06:00',
         id = $3, jsonb_build_object('publicEndTime', deadline)
       FROM (VALUES ($1, '学时公示中', '30', '2026-12-22 16:30:00'),
                    ($2, '学时公示中', NULL, NULL),
                    ($3, '学时公示中', '30', 'invalid'),
                    ($4, NULL, '34', '2026-02-30 09:00:00')) AS activities(id, label, code, deadline)`,
      ids,
    );
    await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+08:00"));
    const main = page.getByRole("main");
    const timeline = main.getByRole("figure", { name: "活动时间线" });
    const steps = timeline.getByRole("listitem");
    await page.goto(`/catalog/young-events/${ids[0]}`);
    await expect(main.getByText(/^(学时公示中|已结束|报名已结束)$/)).toHaveText(
      ["学时公示中"],
    );
    await expect(steps).toHaveText([
      /报名截止.*活动开始.*12-18.*10:00/s,
      /活动结束.*12-18.*12:00/s,
      /公示截止.*12-22.*16:30/s,
    ]);
    await expect(timeline.locator("li time")).toHaveCount(3);
    await page.goto(`/catalog/young-events/${ids[1]}`);
    await expect(steps.last()).toHaveText(/学时公示.*时间未知/s);
    await expect(timeline.locator("li time")).toHaveCount(2);
    await expect(timeline.getByText("开始报名")).toHaveCount(0);
    await expect(timeline).not.toContainText("12-19");
    await page.goto(`/catalog/young-events/${ids[2]}`);
    await expect(main.getByText(/^(来源暂缺|学时公示中|已结束)$/)).toHaveText([
      "来源暂缺",
    ]);
    await expect(timeline.getByText("公示截止")).toHaveCount(0);
    await expect(main.getByRole("link", { name: "前往报名" })).toHaveCount(0);
    await page.goto(`/catalog/young-events/${ids[3]}`);
    await expect(main.getByText(/^(学时审核通过|已结束)$/)).toHaveText([
      "学时审核通过",
    ]);
    await expect(steps.last()).toHaveText(/学时公示.*时间未知/s);
    await expect(timeline.getByText("公示截止")).toHaveCount(0);
  } finally {
    await db.query(
      'DELETE FROM "YoungEvent" WHERE "youngId" = ANY($1::text[])',
      [ids],
    );
    await db.end();
  }
});
