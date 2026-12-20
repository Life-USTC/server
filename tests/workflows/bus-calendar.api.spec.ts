import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client as PostgresClient } from "pg";

test("one shuttle release changes lines, exceptions and service at Shanghai midnight", async ({
  baseURL,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PostgresClient({ connectionString });
  const client = new Client({ name: "dated-shuttle", version: "1.0.0" });
  const versionKey = `operating-${crypto.randomUUID()}`;
  const campuses = [
    { id: 7, name: "太湖路园区", latitude: 31.82, longitude: 117.29 },
    { id: 1, name: "东区", latitude: 31.84, longitude: 117.27 },
  ];
  const route = { id: 13, campuses };
  const title = { "zh-cn": "太湖路园区", "en-us": "Taihu Road" };
  const from = "2036-10-10";
  const until = "2036-10-16";
  const sourceUrl = "https://www.ustc.edu.cn/info/1029/26295.htm";
  const table = {
    title,
    from,
    until,
    extra: false,
    estimatedArrival: false,
    url: sourceUrl,
  };
  const payload = {
    campuses,
    routes: [route],
    weekday_routes: [
      { id: 1, route, table: "summer", time: [["09:10", "09:40"]] },
      {
        id: 2,
        route,
        table: "term",
        time: [["07:10", "07:30"]],
        added: ["07:10"],
        via: { "07:10": { "zh-cn": "途经北门", "en-us": "Via North Gate" } },
      },
    ],
    saturday_routes: [],
    sunday_routes: [
      { id: 1, route, table: "term", time: [["18:00", "18:20"]] },
    ],
    calendar: {
      key: versionKey,
      schema: 1,
      tables: {
        summer: { ...table, until: "2036-10-12", estimatedArrival: true },
        term: { ...table, from: "2036-10-13" },
      },
      windows: [
        {
          from,
          until: "2036-10-10",
          season: "summer",
          kind: "regular",
          services: { summer: "auto" },
          sourceUrl,
        },
        {
          from: "2036-10-11",
          until: "2036-10-11",
          season: "summer",
          kind: "makeup",
          services: { summer: "weekday" },
          sourceUrl,
        },
        {
          from: "2036-10-12",
          until: "2036-10-12",
          season: "summer",
          kind: "holiday",
          services: { summer: "off" },
          sourceUrl,
        },
        {
          from: "2036-10-13",
          until: "2036-10-13",
          season: "term",
          kind: "regular",
          services: { term: "auto" },
          sourceUrl,
        },
        {
          from: "2036-10-14",
          until: "2036-10-14",
          season: "term",
          kind: "holiday",
          services: { term: "sunday" },
          sourceUrl,
        },
        {
          from: "2036-10-16",
          until,
          season: "term",
          kind: "regular",
          services: { term: "auto" },
          sourceUrl,
        },
      ],
    },
  };
  await db.connect();
  try {
    const version = await db.query<{ id: number }>(
      `
      INSERT INTO "BusScheduleVersion"(key,title,checksum,"rawJson","effectiveFrom","effectiveUntil","updatedAt")
      VALUES($1,'Dated service',$1,$2,$3,$4,now()) RETURNING id`,
      [versionKey, payload, from, until],
    );
    await db.query(
      `INSERT INTO "BusTrip" ("versionId","routeId","dayType",position,"stopTimes") VALUES
      ($1,13,'weekday',0,'["09:10","09:40"]'),
      ($1,13,'weekday',1,'["07:10","07:30"]'),
      ($1,13,'sunday',0,'["18:00","18:20"]')`,
      [version.rows[0].id],
    );

    const legacy = "/api/catalog/bus";
    const root = `${legacy}/calendar`;
    const next = `${root}/next?originCampusId=7&destinationCampusId=1`;
    expect((await request.get(`${root}?serviceDate=2036-02-30`)).status()).toBe(
      400,
    );
    const makeup = await request.get(`${root}?serviceDate=2036-10-11`);
    await expect(makeup).toBeOK();
    expect(await makeup.json()).toMatchObject({
      service: {
        date: "2036-10-11",
        season: "summer",
        kind: "makeup",
        dayType: "saturday",
        tables: [{ pattern: "weekday" }],
      },
      trips: [
        {
          dayType: "saturday",
          departureTime: "09:10",
          stopTimes: [{ time: "09:10" }, { time: "09:40", estimated: true }],
        },
      ],
    });
    const suspension = await request.get(`${root}?serviceDate=2036-10-12`);
    expect(await suspension.json()).toMatchObject({
      service: { status: "suspended" },
      trips: [],
    });
    const unavailable = await request.get(`${root}?serviceDate=2036-10-15`);
    expect(await unavailable.json()).toMatchObject({
      service: { status: "unpublished" },
      trips: [],
      routes: [],
    });
    const expired = await request.get(
      `${root}?serviceDate=2036-10-17&versionKey=${versionKey}`,
    );
    expect(await expired.json()).toMatchObject({
      service: { status: "unpublished" },
      trips: [],
    });
    const holiday = await request.get(
      `${legacy}/routes?serviceDate=2036-10-14`,
    );
    expect(await holiday.json()).toMatchObject({
      routes: [{ weekdayTrips: 1, sundayTrips: 0 }],
    });
    const crossDay = {
      serviceDate: "2036-10-13",
      departureTime: "07:10",
      arrivalTime: "07:30",
      departureAtMs: Date.parse("2036-10-13T07:10:00+08:00"),
      serviceInfo: { added: true, sourceUrl, via: "途经北门" },
    };
    for (const choice of ["", `&versionKey=${versionKey}`]) {
      const reply = await request.get(
        `${next}&atTime=2036-10-11T15:30:00Z&locale=zh-cn${choice}`,
      );
      await expect(reply).toBeOK();
      expect(await reply.json()).toMatchObject({
        service: { kind: "makeup" },
        departures: [],
        nextService: { date: "2036-10-13", season: "term" },
        nextDeparture: crossDay,
      });
    }
    const exact = await request.get(
      `${next}&atTime=2036-10-12T16:00:00Z&locale=zh-cn`,
    );
    expect(await exact.json()).toMatchObject({ departures: [crossDay] });
    const classic = await request.get(`${legacy}?serviceDate=2036-10-11`);
    const classicData = await classic.json();
    expect(classicData).not.toHaveProperty("service");
    expect(classicData.trips).toHaveLength(1);
    expect(classicData.trips[0].departureTime).toBe("09:10");
    expect(classicData.trips[0]).not.toHaveProperty("serviceInfo");
    expect(classicData.trips[0].stopTimes[1]).not.toHaveProperty("estimated");
    const legacyNext = await request.get(
      `${legacy}/next?originCampusId=7&destinationCampusId=1&atTime=2036-10-11T15:30:00Z`,
    );
    const classicNext = await legacyNext.json();
    expect(classicNext.nextDeparture.departureTime).toBe("07:10");
    expect(classicNext).not.toHaveProperty("nextService");
    expect(classicNext.nextDeparture).not.toHaveProperty("serviceInfo");
    const gql = await request.post("/api/graphql", {
      data: {
        query: `{catalog {busTimetable(routeId:13, serviceDate:"2036-10-14") {
        service {date kind status tables {pattern}}
        weekday {position stopTimes {time}} sunday {position}
      }}}`,
      },
    });
    await expect(gql).toBeOK();
    expect(await gql.json()).toEqual({
      data: {
        catalog: {
          busTimetable: {
            service: {
              date: "2036-10-14",
              kind: "holiday",
              status: "scheduled",
              tables: [{ pattern: "sunday" }],
            },
            weekday: [
              {
                position: 0,
                stopTimes: [{ time: "18:00" }, { time: "18:20" }],
              },
            ],
            sunday: [],
          },
        },
      },
    });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL)),
    );
    const tool = await client.callTool({
      name: "catalog_bus_timetable_get",
      arguments: { serviceDate: "2036-10-13", mode: "full", locale: "en-us" },
    });
    expect(tool.isError).not.toBe(true);
    expect(tool.structuredContent).toMatchObject({
      service: { date: "2036-10-13", season: "term" },
      trips: [{ position: 0, serviceInfo: { via: "Via North Gate" } }],
    });
    const journey = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: {
        atTime: "2036-10-11T23:30:00+08:00",
        originCampusId: 7,
        destinationCampusId: 1,
        locale: "zh-cn",
        mode: "full",
      },
    });
    expect(journey.structuredContent).toMatchObject({
      nextAvailableDeparture: crossDay,
    });
  } finally {
    await client.close();
    await db.query('DELETE FROM "BusScheduleVersion" WHERE key=$1', [
      versionKey,
    ]);
    await db.end();
  }
});

test("publishing a calendar requires a fresh administrator review", async ({
  request,
}) => {
  const headers = { accept: "application/json", "x-sveltekit-action": "true" };
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  for (const form of [
    { checksum: "", active: "" },
    { checksum: "unknown", active: "mistyped" },
  ]) {
    const response = await request.post("/admin/bus?/importStatic", {
      headers,
      form,
    });
    expect(response.status()).toBe(409);
  }
});
