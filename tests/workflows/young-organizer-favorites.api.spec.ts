import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const favorites = "/api/workspace/young-organizer-subscriptions";
const notices = "/api/workspace/young-notifications";
const subscribe = { data: { subscribed: true } };
const unsubscribe = { data: { subscribed: false } };

test("school organizer favorites deduplicate co-hosted activity notices and keep other reasons", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const [first, legacy, youngId, historyId] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  const second = `${randomUUID()}%合作`;
  const schoolId = (sourceId: string) =>
    `school:${encodeURIComponent(sourceId)}`;
  const endpoint = (id: string) => `${favorites}/${encodeURIComponent(id)}`;
  const a = endpoint(schoolId(first));
  const b = endpoint(schoolId(second));
  const activity = `/api/workspace/young-event-subscriptions/${youngId}`;
  const dates = {
    dateFrom: new Date().toISOString(),
    dateTo: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
  };
  expect((await request.get(a)).status()).toBe(401);
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  await db.connect();
  try {
    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    expect((await request.put(a, subscribe)).status()).toBe(404);
    await db.query(
      `INSERT INTO "YoungOrganization" ("sourceId", name, "nameObservedAt", "nameSourceSha256")
       VALUES ($1, 'Campus Choir', now(), repeat('b', 64)), ($2, 'Chamber Orchestra', now(), repeat('b', 64))`,
      [first, second],
    );
    await db.query(
      `INSERT INTO "YoungOrganizer" (id, name, "normalizedName") VALUES ($1, 'Joint Choir, Orchestra', $1)`,
      [legacy],
    );
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "organizerId", "isActive", "rawJson", "startAt", "endAt", "createdAt")
       VALUES ($1, 'Open rehearsal', $3, true, '{}', now() + interval '1 day', now() + interval '1 day 1 hour',
               (date_trunc('day', now() AT TIME ZONE 'Asia/Shanghai') - interval '1 day') AT TIME ZONE 'Asia/Shanghai'),
              ($2, 'Afternoon recital', $3, true, '{}', now() + interval '1 day', now() + interval '1 day 1 hour',
               (date_trunc('day', now() AT TIME ZONE 'Asia/Shanghai') - interval '1 day') AT TIME ZONE 'Asia/Shanghai')`,
      [youngId, historyId, legacy],
    );
    await db.query(
      `INSERT INTO "YoungEventOrganizationMember" ("eventId", role, "organizationSourceId")
       SELECT e.id, m.role, m.source FROM "YoungEvent" e
       CROSS JOIN (VALUES ('organizer', $3::text), ('sponsor', $3::text), ('organizer', $4::text)) m(role, source)
       WHERE e."youngId" IN ($1, $2)`,
      [youngId, historyId, first, second],
    );

    const initial = await request.get(a);
    await expect(initial).toBeOK();
    expect(initial.headers()["x-life-ustc-school-organizer-favorites"]).toBe(
      "1",
    );
    expect(initial.headers()["cache-control"]).toBe("private, no-store");
    expect(await initial.json()).toEqual({
      organizerId: schoolId(first),
      subscribed: false,
    });
    for (const path of [a, b])
      await expect(await request.put(path, subscribe)).toBeOK();
    const recipients = await db.query(
      `SELECT id FROM public.list_young_notification_recipients(NULL, 100) WHERE id = $1`,
      [user.id],
    );
    expect(recipients.rows).toEqual([{ id: user.id }]);
    await expect(await request.put(endpoint(legacy), subscribe)).toBeOK();
    await expect(await request.put(a, subscribe)).toBeOK();
    expect(await (await other.get(a)).json()).toEqual({
      organizerId: schoolId(first),
      subscribed: false,
    });
    expect(
      (await request.get(endpoint(legacy))).headers()[
        "x-life-ustc-school-organizer-favorites"
      ],
    ).toBeUndefined();

    // Put all follows before the same Shanghai discovery window and tie their ordering.
    for (const table of [
      "UserYoungOrganizerSubscription",
      "UserYoungSchoolOrganizerFavorite",
    ]) {
      await db.query(
        `UPDATE "${table}" SET "createdAt" = (SELECT min("createdAt") FROM "YoungEvent" WHERE "youngId" IN ($1,$2)) - interval '1 second'
         WHERE "userId" = $3 AND "organizerId" IN ($4,$5,$6)`,
        [
          youngId,
          historyId,
          user.id,
          legacy,
          schoolId(first),
          schoolId(second),
        ],
      );
    }
    const expectedIds = [legacy, schoolId(first), schoolId(second)].sort();
    for (let page = 1; page <= expectedIds.length; page++) {
      const result = await request.get(favorites, {
        params: { page, pageSize: 1 },
      });
      await expect(result).toBeOK();
      expect(await result.json()).toMatchObject({
        data: [
          {
            organizerId: expectedIds[page - 1],
            organizer: { id: expectedIds[page - 1] },
          },
        ],
        pagination: { page, pageSize: 1, total: 3, totalPages: 3 },
      });
    }
    const gql = await request.post("/api/graphql", {
      data: {
        query: `query Favorites($organizerId: ID!) {
          workspace {
            youngOrganizerSubscription(organizerId: $organizerId) { organizerId subscribed }
            youngOrganizerSubscriptions { items { organizerId organizer { id name } } }
          }
        }`,
        variables: { organizerId: schoolId(first) },
      },
    });
    await expect(gql).toBeOK();
    const graph = await gql.json();
    expect(graph.errors).toBeUndefined();
    expect(graph.data.workspace.youngOrganizerSubscription).toEqual({
      organizerId: schoolId(first),
      subscribed: true,
    });
    expect(
      graph.data.workspace.youngOrganizerSubscriptions.items.map(
        (row: { organizerId: string }) => row.organizerId,
      ),
    ).toEqual(expectedIds);
    const calendar = await request.get("/api/workspace/calendar/events", {
      params: dates,
    });
    await expect(calendar).toBeOK();
    expect((await calendar.json()).data).not.toContainEqual(
      expect.objectContaining({ youngId }),
    );

    async function schoolNotices() {
      const response = await request.get(notices, {
        params: { pageSize: 100 },
      });
      await expect(response).toBeOK();
      return (await response.json()).data.filter(
        (row: { youngId: string | null; kind: string }) =>
          (row.youngId === youngId || row.youngId === historyId) &&
          row.kind === "organizer_digest",
      );
    }
    const all = await schoolNotices();
    expect(all).toHaveLength(2);
    expect(await schoolNotices()).toEqual(all);
    const notice = all.find(
      (row: { youngId: string }) => row.youngId === youngId,
    );
    const history = all.find(
      (row: { youngId: string }) => row.youngId === historyId,
    );
    expect(notice).toMatchObject({
      organizerId: null,
      youngId,
      title: "Open rehearsal",
      body: "Campus Choir · Chamber Orchestra",
      readAt: null,
    });
    await expect(await request.post(`${notices}/${history.id}/read`)).toBeOK();
    await expect(await request.put(activity, subscribe)).toBeOK();
    await expect(await request.put(activity, unsubscribe)).toBeOK();
    expect(await schoolNotices()).toContainEqual(notice);

    await expect(await request.put(a, unsubscribe)).toBeOK();
    expect(await schoolNotices()).toEqual(
      expect.arrayContaining([
        { ...notice, body: "Chamber Orchestra" },
        { ...history, readAt: expect.any(String) },
      ]),
    );
    await expect(await request.put(b, unsubscribe)).toBeOK();
    expect(await schoolNotices()).toEqual([
      { ...history, readAt: expect.any(String) },
    ]);
    const legacyDigest = await request.get(notices, {
      params: { unread: true, pageSize: 100 },
    });
    await expect(legacyDigest).toBeOK();
    expect((await legacyDigest.json()).data).toContainEqual(
      expect.objectContaining({
        organizerId: legacy,
        youngId: null,
        title: "Joint Choir, Orchestra",
      }),
    );
    const peerNotices = await other.get(notices, { params: { pageSize: 100 } });
    await expect(peerNotices).toBeOK();
    expect((await peerNotices.json()).data).not.toContainEqual(
      expect.objectContaining({ youngId }),
    );
  } finally {
    try {
      await db.query(
        `DELETE FROM "YoungNotification" WHERE "youngId" IN ($1,$2) OR "organizerId" = $3`,
        [youngId, historyId, legacy],
      );
      await db.query(
        `DELETE FROM "UserYoungEventSubscription" WHERE "youngId" IN ($1,$2)`,
        [youngId, historyId],
      );
      await db.query(
        `DELETE FROM "UserYoungOrganizerSubscription" WHERE "organizerId" = $1`,
        [legacy],
      );
      await db.query(
        `DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId" IN ($1,$2)`,
        [first, second],
      );
      await db.query(`DELETE FROM "YoungEvent" WHERE "youngId" IN ($1,$2)`, [
        youngId,
        historyId,
      ]);
      await db.query(
        `DELETE FROM "YoungOrganization" WHERE "sourceId" IN ($1,$2)`,
        [first, second],
      );
      await db.query(`DELETE FROM "YoungOrganizer" WHERE id = $1`, [legacy]);
    } finally {
      await Promise.all([db.end(), other.dispose()]);
    }
  }
});

test("removing a favorite cannot split a page from its total or event details", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const eventId = randomUUID();
  const organizerId = randomUUID();
  const events = "/api/workspace/young-event-subscriptions";
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId",name,"isActive","rawJson") VALUES ($1,'Owner snapshot',true,'{}')`,
      [eventId],
    );
    await db.query(
      `INSERT INTO "YoungOrganizer" (id,name,"normalizedName") VALUES ($1,'Owner snapshot',$1)`,
      [organizerId],
    );
    await expect(await request.put(`${events}/${eventId}`, subscribe)).toBeOK();
    await expect(
      await request.put(`${favorites}/${organizerId}`, subscribe),
    ).toBeOK();
    // Pause the owner's first SELECT after PostgreSQL acquired its snapshot.
    // The fixture connection can remove the row while the request is waiting.
    await db.query(`
      CREATE POLICY pause_listing ON "UserYoungEventSubscription"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING ((SELECT true FROM pg_advisory_xact_lock(2383)));
      CREATE POLICY pause_listing ON "UserYoungOrganizerSubscription"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING ((SELECT true FROM pg_advisory_xact_lock(2383)));
    `);
    for (const { path, expected, remove, id } of [
      {
        path: events,
        expected: { youngId: eventId, event: { youngId: eventId } },
        remove:
          'DELETE FROM "UserYoungEventSubscription" WHERE "userId"=$1 AND "youngId"=$2',
        id: eventId,
      },
      {
        path: favorites,
        expected: { organizerId },
        remove:
          'DELETE FROM "UserYoungOrganizerSubscription" WHERE "userId"=$1 AND "organizerId"=$2',
        id: organizerId,
      },
    ]) {
      const url = `${path}?pageSize=1`;
      await db.query("SELECT pg_advisory_lock(2383)");
      const reading = request.get(url);
      try {
        await expect
          .poll(
            async () =>
              (
                await db.query(
                  `SELECT EXISTS(SELECT FROM pg_locks WHERE locktype='advisory'
             AND NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`,
                )
              ).rows[0].waiting,
          )
          .toBe(true);
        expect((await db.query(remove, [user.id, id])).rowCount).toBe(1);
      } finally {
        await db.query("SELECT pg_advisory_unlock(2383)");
      }
      const result = await reading;
      await expect(result).toBeOK();
      expect(await result.json()).toMatchObject({
        data: [expected],
        pagination: { total: 1, totalPages: 1 },
      });
      expect(await (await request.get(url)).json()).toMatchObject({
        data: [],
        pagination: { total: 0, totalPages: 1 },
      });
    }
  } finally {
    await db.query(`
      DROP POLICY IF EXISTS pause_listing ON "UserYoungEventSubscription";
      DROP POLICY IF EXISTS pause_listing ON "UserYoungOrganizerSubscription";
    `);
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "youngId"=$1',
      [eventId],
    );
    await db.query(
      'DELETE FROM "UserYoungOrganizerSubscription" WHERE "organizerId"=$1',
      [organizerId],
    );
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [eventId]);
    await db.query('DELETE FROM "YoungOrganizer" WHERE id=$1', [organizerId]);
    await db.end();
  }
});
