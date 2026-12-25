import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("the analytics document disallows edge script injection", async ({
  request,
}) => {
  expect((await request.get("/metrics")).status()).toBe(404);
  const endpoint = "/_internal/web-analytics";
  const document = await request.get(endpoint);
  const head = await request.head(endpoint);
  for (const response of [document, head]) {
    const headers = response.headers();
    expect(response.status()).toBe(200);
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["cache-control"]).toContain("no-transform");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["content-security-policy"]).toContain(
      "script-src https://www.googletagmanager.com;",
    );
  }
  expect(await document.text()).not.toContain("<script");
  expect(await head.text()).toBe("");
});

test("foreground reports accept a bounded duration and optional sign-in state without credentials", async ({
  request,
}) => {
  const endpoint = "/_internal/visit";
  const headers = { "x-life-visit-seconds": "7200" };
  const accepted = await request.post(endpoint, { headers });
  expect(accepted.status()).toBe(204);
  expect(accepted.headers()["cache-control"]).toContain("no-store");
  for (const audience of ["anonymous", "authenticated", "unknown"]) {
    const response = await request.post(endpoint, {
      headers: { ...headers, "x-life-visit-audience": audience },
    });
    expect(response.status()).toBe(204);
  }
  for (const audience of ["", "account-123", "anonymous,authenticated"]) {
    const response = await request.post(endpoint, {
      headers: { ...headers, "x-life-visit-audience": audience },
    });
    expect(response.status()).toBe(400);
  }
  expect((await request.get(endpoint)).status()).toBe(405);
  for (const seconds of ["", "-1", "0", "3.5", "7201", "1e3"]) {
    expect(
      (
        await request.post(endpoint, {
          headers: { "x-life-visit-seconds": seconds },
        })
      ).status(),
    ).toBe(400);
  }
  expect(
    (await request.post(endpoint, { headers, data: "private" })).status(),
  ).toBe(400);
  expect(
    (await request.post(`${endpoint}?q=private`, { headers })).status(),
  ).toBe(400);
  for (const [name, value] of [
    ["origin", "https://example.org"],
    ["cookie", "a=private"],
    ["authorization", "Bearer private"],
  ]) {
    expect(
      (
        await request.post(endpoint, { headers: { ...headers, [name]: value } })
      ).status(),
    ).toBe(403);
  }
});

test("bulk and repeated favorites count changed items and distinct owners across collections", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const { favoriteSnapshotPoint } = await import("@/lib/metrics/usage-points");
  const db = new Client({ connectionString });
  await db.connect();
  const { rows: sections } = await db.query(
    'SELECT id FROM "Section" WHERE "retiredAt" IS NULL ORDER BY id LIMIT 2',
  );
  const sectionIds = sections.map(({ id }) => id);
  const {
    rows: [event],
  } = await db.query(
    'SELECT "youngId", "organizerId" FROM "YoungEvent" WHERE "organizerId" IS NOT NULL LIMIT 1',
  );
  const {
    rows: [school],
  } = await db.query(
    'SELECT "sourceId" FROM "YoungOrganization" ORDER BY "sourceId" LIMIT 1',
  );
  const batch = "/api/workspace/subscriptions/batch";
  const eventPath = `/api/workspace/young-event-subscriptions/${encodeURIComponent(event.youngId)}`;
  const organizerPath = `/api/workspace/young-organizer-subscriptions/${encodeURIComponent(event.organizerId)}`;
  const schoolId = `school:${encodeURIComponent(school.sourceId)}`;
  const schoolPath = `/api/workspace/young-organizer-subscriptions/${encodeURIComponent(schoolId)}`;
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  try {
    const grants = await db.query(`
      SELECT rolname FROM pg_roles WHERE rolname IN ('life_ustc_runtime', 'life_ustc_auth_runtime','life_ustc_maintenance_runtime')
      AND has_function_privilege(rolname, 'public.favorite_object_usage()', 'EXECUTE')`);
    expect(grants.rows).toEqual([{ rolname: "life_ustc_maintenance_runtime" }]);
    const maintenance = new Client({
      connectionString: process.env.MAINTENANCE_DATABASE_URL,
    });
    await maintenance.connect();
    try {
      expect(
        (
          await maintenance.query(
            "SELECT * FROM public.favorite_object_usage()",
          )
        ).rowCount,
      ).toBe(8);
      await expect(
        maintenance.query('SELECT "userId" FROM "SavedItem"'),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await maintenance.end();
    }
    const before = (
      await db.query(
        "SELECT items::int, owners::int FROM public.favorite_object_usage() WHERE kind='all'",
      )
    ).rows[0];
    for (const reminder of [true, false]) {
      await expect(
        await request.post(batch, { data: { action: "add", sectionIds } }),
      ).toBeOK();
      await expect(
        await request.put(eventPath, {
          data: { subscribed: true, remindStart: reminder },
        }),
      ).toBeOK();
      for (const path of [organizerPath, schoolPath])
        await expect(
          await request.put(path, { data: { subscribed: true } }),
        ).toBeOK();
    }
    await expect(
      await request.get("/__scheduled", { params: { cron: "*/10 * * * *" } }),
    ).toBeOK();
    const snapshot = async () =>
      favoriteSnapshotPoint(
        (
          await db.query(
            "SELECT kind, items, owners, targets, courses FROM public.favorite_object_usage()",
          )
        ).rows,
      );
    const saved = await snapshot();
    expect(saved.indexes).toEqual(["favorite-snapshot"]);
    expect(saved.blobs).toEqual([
      "favorite_snapshot_v2",
      expect.any(String),
      "1",
      "2",
      "0",
      "0",
      "0",
      "0",
    ]);
    expect(saved.doubles).toHaveLength(18);
    expect(saved.doubles.slice(0, 2)).toEqual([
      before.items + 5,
      before.owners + 1,
    ]);
    expect(saved.doubles.slice(6, 8)).toEqual([2, 1]);
    for (const path of [eventPath, organizerPath, schoolPath]) {
      for (let attempt = 0; attempt < 2; attempt++)
        await expect(
          await request.put(path, { data: { subscribed: false } }),
        ).toBeOK();
    }
    await expect(
      await request.post(batch, { data: { action: "remove", sectionIds } }),
    ).toBeOK();
    const restored = await snapshot();
    expect(restored.doubles.slice(0, 2)).toEqual([before.items, before.owners]);
    expect(restored.doubles.slice(6, 8)).toEqual([0, 0]);
  } finally {
    await db.query(
      'DELETE FROM "UserSectionSubscription" WHERE "userId"=$1 AND "sectionId"=ANY($2::int[])',
      [user.id, sectionIds],
    );
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "userId"=$1 AND "youngId"=$2',
      [user.id, event.youngId],
    );
    await db.query(
      'DELETE FROM "UserYoungOrganizerSubscription" WHERE "userId"=$1 AND "organizerId"=$2',
      [user.id, event.organizerId],
    );
    await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "userId"=$1 AND "sourceId"=$2',
      [user.id, school.sourceId],
    );
    await db.end();
  }
});

test("course saves count distinct objects and owners independently of classes", async ({
  request,
  playwright,
  baseURL,
}) => {
  const db = new Client({
    connectionString: process.env.FUNCTION_OWNER_DATABASE_URL,
  });
  await db.connect();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  const { favoriteSnapshotPoint } = await import("@/lib/metrics/usage-points");
  const read = async () =>
    (await db.query("SELECT * FROM public.favorite_object_usage()")).rows;
  const rows = await read();
  const initial = favoriteSnapshotPoint(rows);
  expect(() =>
    favoriteSnapshotPoint(rows.filter((row) => row.kind !== "room")),
  ).toThrow("Incomplete");
  const {
    rows: [course],
  } = await db.query(`
    SELECT c."jwId" FROM "UserSectionSubscription" u
    JOIN "Section" s ON s.id = u."sectionId" JOIN "Course" c ON c.id = s."courseId"
    GROUP BY c."jwId" HAVING count(DISTINCT s.id)>1 LIMIT 1`);
  const coursePath = `/api/workspace/saved-items/course/${course.jwId}`;
  const teacherPath = "/api/workspace/saved-items/teacher/1";
  try {
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    for (const client of [request, other, other])
      await expect(await client.put(coursePath)).toBeOK();
    await expect(await request.put(teacherPath)).toBeOK();
    const saved = favoriteSnapshotPoint(await read());
    expect(saved.doubles.slice(0, 2)).toEqual([initial.doubles[0] + 3, 2]);
    expect(saved.doubles.slice(8, 12)).toEqual([2, 2, 1, 1]);
    expect(saved.blobs.slice(4, 6)).toEqual(["1", "1"]);
    // One directly saved course was already represented by two classes.
    expect(saved.doubles[16]).toBeLessThan(saved.doubles[2]);
    expect(saved.doubles[17]).toBe(saved.doubles[16]);
    expect(saved.doubles[17]).toBe(initial.doubles[17]);
    expect(JSON.stringify(saved)).not.toContain(String(course.jwId));
    for (const client of [request, request, other])
      await expect(await client.delete(coursePath)).toBeOK();
    await expect(await request.delete(teacherPath)).toBeOK();
    expect(favoriteSnapshotPoint(await read())).toEqual(initial);
  } finally {
    await request.delete(coursePath);
    await request.delete(teacherPath);
    await other.delete(coursePath);
    await other.dispose();
    await db.end();
  }
});

test("map reports only accept a single anonymous action", async ({
  request,
}) => {
  const path = "/_internal/map-action";
  const headers = { "x-life-map-action": "place" };
  expect((await request.post(path, { headers })).status()).toBe(204);
  for (const extra of [
    { "x-life-map-action": "somewhere" },
    { "x-life-visit-audience": "anonymous" },
    { "x-life-map-action": "room,place" },
  ] as Record<string, string>[]) {
    expect(
      (
        await request.post(path, { headers: { ...headers, ...extra } })
      ).status(),
    ).toBe(400);
  }
  expect((await request.post(path + "?q=x", { headers })).status()).toBe(400);
  expect((await request.post(path, { headers, data: "x" })).status()).toBe(400);
  expect(
    (
      await request.post(path, { headers: { ...headers, cookie: "test=1" } })
    ).status(),
  ).toBe(403);
});
