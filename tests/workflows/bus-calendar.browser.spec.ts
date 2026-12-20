import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("a shuttle rider can move from break to suspension, term and an unpublished day", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const key = `calendar-ui-${crypto.randomUUID()}`;
  const campuses = [
    { id: 7, name: "太湖路园区", latitude: 31.82, longitude: 117.29 },
    { id: 1, name: "东区", latitude: 31.84, longitude: 117.27 },
  ];
  const route = { id: 13, campuses };
  const sourceUrl = "https://www.ustc.edu.cn/info/1029/26295.htm";
  const from = "2035-08-25";
  const until = "2035-08-29";
  const table = {
    title: { "zh-cn": "太湖路园区", "en-us": "Taihu Road" },
    from,
    until,
    extra: false,
    estimatedArrival: false,
    url: sourceUrl,
  };
  const data = {
    campuses,
    routes: [route],
    weekday_routes: [
      { id: 1, route, table: "summer", time: [["09:10", "09:40"]] },
      {
        id: 2,
        route,
        table: "fall",
        time: [["07:10", "07:30"]],
        added: ["07:10"],
        via: { "07:10": { "zh-cn": "途经北门", "en-us": "Via North Gate" } },
      },
    ],
    saturday_routes: [],
    sunday_routes: [],
    calendar: {
      schema: 1,
      key,
      tables: {
        summer: { ...table, until: "2035-08-26", estimatedArrival: true },
        fall: { ...table, from: "2035-08-27" },
      },
      windows: [
        {
          from,
          until: from,
          season: "summer",
          kind: "regular",
          sourceUrl,
          services: { summer: "weekday" },
        },
        {
          from: "2035-08-26",
          until: "2035-08-26",
          season: "summer",
          kind: "holiday",
          sourceUrl,
          services: { summer: "off" },
        },
        {
          from: "2035-08-27",
          until: "2035-08-27",
          season: "term",
          kind: "regular",
          sourceUrl,
          services: { fall: "auto" },
        },
        {
          from: until,
          until,
          season: "term",
          kind: "regular",
          sourceUrl,
          services: { fall: "auto" },
        },
      ],
    },
  };
  await db.connect();
  try {
    const version = await db.query<{ id: number }>(
      `INSERT INTO "BusScheduleVersion"(key,title,checksum,"rawJson","effectiveFrom","effectiveUntil","updatedAt")
      VALUES($1,'Calendar UI',$1,$2,$3,$4,now()) RETURNING id`,
      [key, data, from, until],
    );
    await db.query(
      `INSERT INTO "BusTrip" ("versionId","routeId","dayType",position,"stopTimes") VALUES
      ($1,13,'weekday',0,'["09:10","09:40"]'), ($1,13,'weekday',1,'["07:10","07:30"]')`,
      [version.rows[0].id],
    );
    await page.clock.setFixedTime(new Date("2035-08-25T06:00:00+08:00"));
    await page.goto("/catalog/bus?from=7&to=1");
    await page
      .getByRole("tab", { name: "Full timetable", exact: true })
      .click();
    const timetable = page.getByRole("table", { name: "Campus shuttle" });
    const next = page.getByRole("button", { name: "Next day", exact: true });
    await expect(
      page.getByRole("button", { name: /2035-08-25 · Summer break/ }),
    ).toBeVisible();
    await expect(timetable).toContainText("09:10");
    await expect(timetable).toContainText("~09:40");
    await next.click();
    await expect(
      page.getByText("This line is suspended on the selected date."),
    ).toBeVisible();
    await expect(timetable).toHaveCount(0);
    await next.click();
    await expect(
      page.getByRole("button", { name: /2035-08-27 · In term/ }),
    ).toBeVisible();
    await expect(timetable).toContainText("07:10");
    await expect(timetable).toContainText("Via North Gate");
    await expect(timetable).not.toContainText("09:10");
    await next.click();
    await expect(
      page.getByText(
        "The university has not published a timetable for this date.",
      ),
    ).toBeVisible();
    await expect(timetable).toHaveCount(0);
    await page
      .getByRole("button", { name: "Previous day", exact: true })
      .click();
    await expect(timetable).toContainText("07:10");
  } finally {
    await db.query('DELETE FROM "BusScheduleVersion" WHERE key=$1', [key]);
    await db.end();
  }
});

test("a journey from a stop opening tomorrow survives a link, reload and a saved selection", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  // The page snapshot uses the server's own Shanghai civil day.
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  });
  const now = Date.now();
  const today = format.format(now);
  const tomorrow = format.format(now + 86_400_000);
  const key = `calendar-link-${crypto.randomUUID()}`;
  const east = { id: 1, name: "东区", latitude: 31.84, longitude: 117.27 };
  const park = {
    id: 7,
    name: "太湖路园区",
    latitude: 31.82,
    longitude: 117.29,
  };
  const gate = { id: 9, name: "高新南门", latitude: 31.82, longitude: 117.11 };
  const current = { id: 13, campuses: [park, east] };
  const future = { id: 14, campuses: [gate, east] };
  const sourceUrl = "https://www.ustc.edu.cn/info/1029/26296.htm";
  const table = {
    title: { "zh-cn": "校车", "en-us": "Shuttle" },
    extra: false,
    estimatedArrival: false,
    url: sourceUrl,
  };
  const data = {
    campuses: [park, east, gate],
    routes: [current, future],
    weekday_routes: [
      { id: 1, route: current, table: "old", time: [["09:10", "09:40"]] },
      { id: 2, route: future, table: "new", time: [["07:20", "08:00"]] },
    ],
    saturday_routes: [],
    sunday_routes: [],
    calendar: {
      schema: 1,
      key,
      tables: {
        old: { ...table, from: today, until: today },
        new: { ...table, from: tomorrow, until: tomorrow },
      },
      windows: [
        {
          from: today,
          until: today,
          season: "term",
          kind: "regular",
          sourceUrl,
          services: { old: "weekday" },
        },
        {
          from: tomorrow,
          until: tomorrow,
          season: "term",
          kind: "regular",
          sourceUrl,
          services: { new: "weekday" },
        },
      ],
    },
  };
  // Use the real activation action to invalidate the cache in both directions.
  // The rider's browser stays signed out.
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const headers = { accept: "application/json", "x-sveltekit-action": "true" };
  const activate = "/admin/bus?/activateVersion";
  await db.connect();
  const previous = await db.query<{ id: number }>(
    'SELECT id FROM "BusScheduleVersion" WHERE "isEnabled"',
  );
  try {
    expect(previous.rows).toHaveLength(1);
    const version = await db.query<{ id: number }>(
      `INSERT INTO "BusScheduleVersion"(key,title,checksum,"rawJson","effectiveFrom","effectiveUntil","isEnabled","updatedAt")
      VALUES($1,'Calendar link',$1,$2,$3,$4,false,now()) RETURNING id`,
      [key, data, today, tomorrow],
    );
    await db.query(
      `INSERT INTO "BusTrip" ("versionId","routeId","dayType",position,"stopTimes") VALUES
      ($1,13,'weekday',0,'["09:10","09:40"]'), ($1,14,'weekday',0,'["07:20","08:00"]')`,
      [version.rows[0].id],
    );
    await expect(
      await request.post(activate, {
        headers,
        form: { id: version.rows[0].id },
      }),
    ).toBeOK();
    await page.clock.install({ time: new Date(`${today}T23:57:00+08:00`) });
    const origin = page
      .getByRole("main")
      .getByRole("button", { name: /^From\s/ });
    const live = page.getByRole("region", { name: "Next departure" });
    await page.goto("/catalog/bus?from=9&to=1");
    await expect(origin).toContainText("高新南门");
    await expect(live.locator("time")).toHaveText("07:20");
    await page
      .getByRole("tab", { name: "Full timetable", exact: true })
      .click();
    const timetable = page.getByRole("table", { name: "Campus shuttle" });
    await expect(
      page.getByRole("button", { name: new RegExp(today) }),
    ).toBeVisible();
    await expect(
      page.getByText("No trips are scheduled between these stops on this day."),
    ).toBeVisible();
    await expect(timetable).toHaveCount(0);
    await page.getByRole("button", { name: "Next day", exact: true }).click();
    await expect(timetable).toContainText("07:20");
    await expect(timetable).not.toContainText("09:10");
    const map = page
      .getByRole("main")
      .getByRole("link", { name: "Transit map" });
    await expect(map).toHaveAttribute("href", "/catalog/bus/map");
    await page.reload();
    await expect(origin).toContainText("高新南门");
    await page.goto("/catalog/bus?from=1&to=9");
    await expect(origin).toContainText("太湖路园区");
    await page.evaluate(() =>
      localStorage.setItem(
        "life-ustc:recent-bus-route:v1",
        JSON.stringify({ startCampusId: 9, endCampusId: 1 }),
      ),
    );
    await page.goto("/catalog/bus");
    await expect(origin).toContainText("高新南门");
    await expect(live.locator("time")).toHaveText("07:20");
    // Keep the preview open while the new route actually starts operating.
    await page
      .getByRole("tab", { name: "Full timetable", exact: true })
      .click();
    await page.getByRole("button", { name: "Next day", exact: true }).click();
    await expect(timetable).toContainText("07:20");
    await expect(map).toHaveAttribute("href", "/catalog/bus/map");
    await page.clock.fastForward(4 * 60_000);
    await expect(map).toHaveAttribute("href", "/catalog/bus/map?from=9&to=1");
    await expect(origin).toContainText("高新南门");
    await expect(timetable).toContainText("07:20");
  } finally {
    try {
      if (previous.rows.length === 1) {
        await expect(
          await request.post(activate, {
            headers,
            form: { id: previous.rows[0].id },
          }),
        ).toBeOK();
      }
      await db.query('DELETE FROM "BusScheduleVersion" WHERE key=$1', [key]);
    } finally {
      await db.end();
    }
  }
});
