import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("both search scopes use the activity directory's terms, priority and per-group limit", async ({
  request,
}) => {
  for (const search of [
    "Fixture",
    "义工",
    "摄影 图书馆",
    "Primary Unit 示例",
    "校团委",
    "Program Sponsor",
  ]) {
    const directory = await request.get("/api/catalog/young-events", {
      params: { search, pageSize: 2 },
    });
    await expect(directory).toBeOK();
    const { data } = await directory.json();
    const response = await request.get("/api/search", {
      params: { q: search, limit: 2, locale: "zh-cn" },
    });
    await expect(response).toBeOK();
    const { groups } = await response.json();
    const events = groups.find(
      (group: { type: string }) => group.type === "youngEvents",
    );
    expect(
      events?.items.map((item: { title: string }) => item.title) ?? [],
    ).toEqual(data.map((row: { name: string }) => row.name));
  }

  for (const scope of ["catalog", "workspace"]) {
    const response = await request.get("/api/search", {
      params: { query: "  第二课堂  ", locale: "zh-cn", scope, limit: 1 },
    });
    await expect(response).toBeOK();
    expect(response.headers()["cache-control"]).toContain(
      scope === "workspace" ? "no-store" : "public",
    );
    const { groups, query } = await response.json();
    expect(query).toBe("第二课堂");
    expect(groups).toEqual([
      {
        type: "youngEvents",
        viewAllHref: `/catalog/young-events?search=${encodeURIComponent(query)}`,
        items: [
          {
            id: "youngEvent:dev-scenario-young-event",
            title: "第二课堂示例活动",
            description: expect.stringMatching(
              /2026-05-10 14:00–16:00.*东区图书馆/,
            ),
            href: "/catalog/young-events/dev-scenario-young-event",
          },
        ],
      },
      expect.objectContaining({
        type: "links",
        viewAllHref: `/catalog/links?search=${encodeURIComponent(query)}`,
        items: [
          expect.objectContaining({
            id: "link:second-classroom",
            external: true,
          }),
        ],
      }),
    ]);
  }
});

test("academic and link questions continue with their resolved directory terms", async ({
  request,
}) => {
  for (const [q, type, subject] of [
    ["谁教密码工程原理与实践", "sections", "密码工程原理与实践"],
    ["王伟老师有哪些课", "teachers", "王伟"],
    ["IS3003", "courses", "IS3003"],
    ["VPN 入口在哪？", "links", "VPN"],
  ] as const) {
    const response = await request.get("/api/search", { params: { q } });
    await expect(response).toBeOK();
    const result = await response.json();
    expect(result.query).toBe(q);
    expect(result.groups).toContainEqual(
      expect.objectContaining({
        type,
        viewAllHref: `/catalog/${type}?${new URLSearchParams({ search: subject })}`,
      }),
    );
  }
});

test("live activities distinguish registration windows, public school names and legacy targets", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = randomUUID();
  const sourceId = `${id}+%`;
  const name = `Workshop ${id} & A+B`;
  await db.connect();
  try {
    await db.query(
      'INSERT INTO "YoungOrganizer" (id, name, "normalizedName") VALUES ($1, $2, lower($2))',
      [id, name],
    );
    await db.query(
      `INSERT INTO "YoungOrganization" ("sourceId", name, "nameObservedAt", "nameSourceSha256") VALUES ($1, $2, now(), repeat('a',64))`,
      [sourceId, name],
    );
    const events = await db.query(
      `WITH clock AS (SELECT now() AT TIME ZONE 'UTC' AS t)
       INSERT INTO "YoungEvent" ("youngId", name, "organizerId", "isActive", "requiresSignup", status,
         "signupStatusCode", "startAt", "endAt", "applyStartAt", "applyEndAt", "rawJson")
       SELECT $1::text || '-' || i, $2::text || ' ' || i, $1, true, true, '报名中', '26',
         t - interval '2 days', t + interval '2 days', t - interval '1 day',
         t + i * interval '1 hour', '{"private":"never returned"}'::jsonb
       FROM clock, unnest(ARRAY[1,-1]) i RETURNING id`,
      [id, name],
    );
    await db.query(
      `INSERT INTO "YoungEventOrganizationMember" ("eventId", role, "organizationSourceId")
        VALUES ($1, 'organizing_unit', $2), ($1, 'organizer', $2)`,
      [events.rows[0].id, sourceId],
    );
    const response = await request.get("/api/search", {
      params: { q: name, locale: "en-us" },
    });
    await expect(response).toBeOK();
    const { groups } = await response.json();
    expect(groups.map((g: { type: string }) => g.type)).toEqual([
      "youngEvents",
      "youngOrganizers",
    ]);
    const [activities, organizers] = groups;
    expect(activities.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: `${name} 1`,
          description: expect.stringMatching(/In progress.*Registration open/),
        }),
        expect.objectContaining({
          title: `${name} -1`,
          description: expect.stringMatching(
            /In progress.*Registration closed/,
          ),
        }),
      ]),
    );
    expect(organizers.items).toHaveLength(2);
    const schoolId = `school:${encodeURIComponent(sourceId)}`;
    expect(organizers.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: name,
          href: `/catalog/young-organizers/${encodeURIComponent(schoolId)}`,
          description: expect.stringContaining("Signup list 1"),
        }),
        expect.objectContaining({
          title: name,
          href: `/catalog/young-organizers/${id}`,
          description: expect.stringContaining("Signup list 2"),
        }),
      ]),
    );
    for (const group of groups) {
      expect(
        new URL(group.viewAllHref, response.url()).searchParams.get("search"),
      ).toBe(name);
      for (const item of group.items)
        await expect(await request.get(item.href)).toBeOK();
    }
    expect(JSON.stringify(groups)).not.toContain("never returned");
  } finally {
    try {
      await db.query('DELETE FROM "YoungEvent" WHERE "organizerId" = $1', [id]);
      await db.query('DELETE FROM "YoungOrganization" WHERE "sourceId" = $1', [
        sourceId,
      ]);
      await db.query('DELETE FROM "YoungOrganizer" WHERE id = $1', [id]);
    } finally {
      await db.end();
    }
  }
});

test("room results require a marked classroom and support normalized codes and building names", async ({
  request,
}) => {
  const reference = await request.get("/api/catalog/rooms/3A204/map");
  await expect(reference).toBeOK();
  const room = await reference.json();
  const exact = await request.get("/api/search", {
    params: { q: "３ａ２０４", limit: 1, locale: "en-us" },
  });
  await expect(exact).toBeOK();
  const { groups } = await exact.json();
  if (room.status !== "highlighted") {
    expect(groups).not.toContainEqual(
      expect.objectContaining({ type: "rooms" }),
    );
    return;
  }
  expect(groups[0]).toMatchObject({
    type: "rooms",
    items: [
      {
        id: "room:3A204",
        title: "3A204",
        href: "/catalog/rooms/3A204",
        description: expect.stringContaining(
          `${room.building} · Floor ${room.floor}`,
        ),
      },
    ],
  });
  const q = `${room.building} 204`;
  const byName = await request.get("/api/search", {
    params: { q, locale: "zh-cn" },
  });
  await expect(byName).toBeOK();
  const rooms = (await byName.json()).groups.find(
    (group: { type: string }) => group.type === "rooms",
  );
  expect(rooms.items).toContainEqual(
    expect.objectContaining({ href: "/catalog/rooms/3A204" }),
  );
  expect(
    new URL(rooms.viewAllHref, byName.url()).searchParams.get("search"),
  ).toBe(q);
  const unknown = await request.get("/api/search", {
    params: { q: "3A204999999" },
  });
  await expect(unknown).toBeOK();
  expect((await unknown.json()).groups).not.toContainEqual(
    expect.objectContaining({ type: "rooms" }),
  );
});

test("room names in either language can locate a marked room but cannot create a map", async ({
  request,
}) => {
  const reference = await request.get("/api/catalog/rooms/3A204/map");
  await expect(reference).toBeOK();
  const { status } = await reference.json();
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const key = randomUUID().slice(0, 7);
  const jwId = Number.parseInt(key, 16) + 500_000_000;
  const nameCn = `制图室${key}`;
  const nameEn = `Design Lab ${key}`;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Room" ("jwId", code, "nameCn", "nameEn", virtual, "seatsForSection", seats)
       VALUES ($1,'3A204',$2,$3,false,20,20),($1::int+1,'3A204999999',$2,$3,false,20,20)`,
      [jwId, nameCn, nameEn],
    );
    for (const [q, locale, localized] of [
      [nameCn, "en-us", nameEn],
      [nameEn, "zh-cn", nameCn],
    ]) {
      const result = await request.get("/api/search", {
        params: { q, locale },
      });
      await expect(result).toBeOK();
      const rooms = (await result.json()).groups.find(
        (group: { type: string }) => group.type === "rooms",
      );
      if (status === "highlighted") {
        expect(rooms.items).toEqual([
          expect.objectContaining({
            title: "3A204",
            description: expect.stringContaining(localized),
            href: "/catalog/rooms/3A204",
          }),
        ]);
      } else expect(rooms).toBeUndefined();
    }
  } finally {
    await db
      .query('DELETE FROM "Room" WHERE "jwId" IN ($1,$2) AND "nameCn" = $3', [
        jwId,
        jwId + 1,
        nameCn,
      ])
      .finally(() => db.end());
  }
});
