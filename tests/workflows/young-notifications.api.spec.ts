import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

type Notice = {
  id: string;
  kind: string;
  organizerId: string | null;
  youngId: string | null;
  readAt: string | null;
};

test("Young reminders, read history and organizer follows stay with their owner", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const youngId = randomUUID();
  const organizerId = randomUUID();
  const singleId = randomUUID();
  const choir = randomUUID();
  const orchestra = randomUUID();
  const single = `/api/workspace/young-organizer-subscriptions/${singleId}`;
  const event = `/api/workspace/young-event-subscriptions/${youngId}`;
  const organizer = `/api/workspace/young-organizer-subscriptions/${organizerId}`;
  const notices = "/api/workspace/young-notifications";
  const unreadOnly = { params: { unread: true } };
  const now = Date.now();
  const calendar = `/api/workspace/calendar/events?${new URLSearchParams({
    dateFrom: new Date(now).toISOString(),
    dateTo: new Date(now + 4 * 60 * 60 * 1000).toISOString(),
  })}`;
  const activity = expect.objectContaining({ type: "young_event", youngId });
  const subscribe = { data: { subscribed: true } };
  const unsubscribe = { data: { subscribed: false } };

  expect((await request.get(notices)).status()).toBe(401);
  const owner = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(owner).toBeOK();
  const { user } = await owner.json();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  await db.connect();
  try {
    const login = await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    });
    await expect(login).toBeOK();
    const { user: peer } = await login.json();

    // Registration is already open. Both the deadline and start are still ahead.
    await db.query(
      `INSERT INTO "YoungOrganizer" (id, name, "normalizedName")
       VALUES ($1, 'Campus choir, Chamber orchestra', $1), ($2, 'Campus choir', $2)`,
      [organizerId, singleId],
    );
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", "organizerId", name, "isActive", "rawJson",
                               "applyStartAt", "applyEndAt", "startAt", "endAt")
       VALUES ($1, $2, 'Choir rehearsal', true, '{}',
               now() - interval '1 hour', now() + interval '20 minutes',
               now() + interval '40 minutes', now() + interval '2 hours')`,
      [youngId, organizerId],
    );
    await test.step("following an organizer alone adds no calendar entry", async () => {
      await expect(await request.put(organizer, subscribe)).toBeOK();
      expect(await (await request.get(event)).json()).toMatchObject({
        subscribed: false,
      });
      expect(await (await other.get(organizer)).json()).toMatchObject({
        subscribed: false,
      });
      const page = await request.get(calendar);
      await expect(page).toBeOK();
      expect((await page.json()).data).not.toContainEqual(activity);
    });
    const { digestId, singleDigest } =
      await test.step("generate separate Shanghai-day digests for a joint organizer and a member", async () => {
        expect(await (await request.get(single)).json()).toMatchObject({
          subscribed: false,
        });
        await expect(await request.put(single, subscribe)).toBeOK();

        // Shanghai midnight is stored as a UTC timestamp in discovery and follow records.
        const bounds = await db.query(
          `SELECT ((now() AT TIME ZONE 'Asia/Shanghai')::date - 1)::timestamp
                  AT TIME ZONE 'Asia/Shanghai' AS midnight`,
        );
        const yesterday = bounds.rows[0].midnight.toISOString();
        await db.query(
          `UPDATE "UserYoungOrganizerSubscription"
           SET "createdAt" = $1::timestamp + CASE WHEN "organizerId" = $2
             THEN interval '1 hour' ELSE interval '-1 hour' END
           WHERE "userId" = $3 AND "organizerId" IN ($2, $4)`,
          [yesterday, organizerId, user.id, singleId],
        );
        await db.query(
          `UPDATE "YoungEvent" SET "createdAt" = $1::timestamp + interval '2 hours'
           WHERE "youngId" = $2`,
          [yesterday, youngId],
        );
        await db.query(
          `INSERT INTO "YoungEvent" ("youngId", "organizerId", name, "isActive", "rawJson",
                                     "createdAt", "sourceMissing", "startAt")
           SELECT $1 || '-' || name, organizer, name, true, '{}',
                  $2::timestamp + discovery, missing, now() + starts
           FROM (VALUES
             ('PriorDay', $3, interval '-30 minutes', false, interval '1 day'),
             ('Audition', $3, interval '0 hours', false, interval '1 day'),
             ('BeforeFollow', $4, interval '0 hours', false, interval '1 day'),
             ('AtFollow', $4, interval '1 hour', false, interval '1 day'),
             ('Started', $4, interval '2 hours', false, interval '-1 hour'),
             ('Missing', $4, interval '2 hours', true, interval '1 day'),
             ('Today', $4, interval '1 day', false, interval '1 day')
           ) AS samples(name, organizer, discovery, missing, starts)`,
          [youngId, yesterday, singleId, organizerId],
        );
        // The same school organization appears in both activities, even in several roles.
        await db.query(
          'INSERT INTO "YoungOrganization" ("sourceId") VALUES ($1), ($2)',
          [choir, orchestra],
        );
        const members = await db.query(
          `INSERT INTO "YoungEventOrganizationMember" ("eventId", role, "organizationSourceId")
           SELECT e.id, member.role, member.source
           FROM "YoungEvent" e JOIN (VALUES
             ($1, 'organizer', $2), ($1, 'organizer', $3),
             ($1, 'sponsor', $2), ($1 || '-Audition', 'organizer', $2)
           ) AS member(activity, role, source) ON e."youngId" = member.activity`,
          [youngId, choir, orchestra],
        );
        expect(members.rowCount).toBe(4);
        const first = await request.get(notices);
        await expect(first).toBeOK();
        const { data }: { data: Notice[] } = await first.json();
        expect(data).toHaveLength(2);
        const joint = data.find((row) => row.organizerId === organizerId);
        const solo = data.find((row) => row.organizerId === singleId);
        if (!joint || !solo) throw new Error("Missing organizer digest");
        expect(joint).toMatchObject({
          kind: "organizer_digest",
          title: "Campus choir, Chamber orchestra",
          body: "1 个新活动 / new events: Choir rehearsal",
          youngId: null,
          readAt: null,
        });
        expect(solo).toMatchObject({
          kind: "organizer_digest",
          title: "Campus choir",
          body: "1 个新活动 / new events: Audition",
          youngId: null,
          readAt: null,
        });
        const again = await request.get(notices);
        await expect(again).toBeOK();
        expect((await again.json()).data).toEqual(data);
        const subscriptions = await db.query(
          `SELECT 1 FROM "UserYoungEventSubscription" s JOIN "YoungEvent" e USING ("youngId")
           WHERE e."organizerId" IN ($1, $2)`,
          [organizerId, singleId],
        );
        expect(subscriptions.rowCount).toBe(0);
        await expect(await request.post(`${notices}/${solo.id}/read`)).toBeOK();
        await expect(await request.put(single, unsubscribe)).toBeOK();
        return { digestId: joint.id, singleDigest: solo };
      });

    for (const actor of [request, other]) {
      await expect(await actor.put(event, subscribe)).toBeOK();
      const page = await actor.get(calendar);
      await expect(page).toBeOK();
      expect((await page.json()).data).toContainEqual(activity);
    }
    const mine = await request.get(notices, unreadOnly);
    await expect(mine).toBeOK();
    expect(mine.headers()["cache-control"]).toBe("private, no-store");
    const { data }: { data: Notice[] } = await mine.json();
    expect(data.map((row) => row.kind).sort()).toEqual([
      "event_start",
      "organizer_digest",
      "signup_deadline",
    ]);
    const deadline = data.find((row) => row.kind === "signup_deadline");
    if (!deadline) throw new Error("Missing signup deadline");
    const changed =
      await test.step("a new venue adds one notice and preserves the original reminders", async () => {
        await db.query(
          'UPDATE "YoungEvent" SET location = $1 WHERE "youngId" = $2',
          ["Auditorium", youngId],
        );
        const refresh = await request.get(notices, unreadOnly);
        await expect(refresh).toBeOK();
        const updated: Notice[] = (await refresh.json()).data;
        expect(updated).toHaveLength(data.length + 1);
        expect(updated).toEqual(expect.arrayContaining(data));
        const change = updated.find((row) => row.kind === "event_changed");
        if (!change) throw new Error("Missing venue change");
        expect(change).toMatchObject({ youngId, readAt: null });
        return change;
      });

    const foreign = await other.get(notices);
    await expect(foreign).toBeOK();
    const theirs: Notice[] = (await foreign.json()).data;
    expect(theirs.map((row) => row.kind).sort()).toEqual([
      "event_changed",
      "event_start",
      "signup_deadline",
    ]);
    for (const row of theirs) {
      expect(row).toMatchObject({ youngId, readAt: null });
    }

    await test.step("only the recipient can mark a reminder read", async () => {
      const path = `${notices}/${deadline.id}/read`;
      expect((await other.post(path)).status()).toBe(404);
      const unread = await request.get(notices, unreadOnly);
      await expect(unread).toBeOK();
      expect((await unread.json()).data).toEqual(
        expect.arrayContaining([...data, changed]),
      );
      const read = await request.post(path);
      await expect(read).toBeOK();
      expect(await read.json()).toEqual({ id: deadline.id, success: true });
    });

    await test.step("disabling reminders clears matching unread rows and preserves read history", async () => {
      await expect(
        await request.put(event, {
          data: { subscribed: true, remindStart: false, remindDeadline: false },
        }),
      ).toBeOK();
      expect(await (await request.get(event)).json()).toMatchObject({
        subscribed: true,
        remindStart: false,
        remindDeadline: false,
        remindSignup: true,
      });
      const unread = await request.get(notices, unreadOnly);
      await expect(unread).toBeOK();
      expect(await unread.json()).toMatchObject({
        data: expect.arrayContaining([
          changed,
          expect.objectContaining({
            id: digestId,
            organizerId,
            kind: "organizer_digest",
            readAt: null,
          }),
        ]),
        pagination: { total: 2 },
      });
      expect((await (await request.get(calendar)).json()).data).toContainEqual(
        activity,
      );
      const stored = await db.query(
        `SELECT id, "readAt" IS NOT NULL AS read FROM "YoungNotification"
         WHERE "youngId" = $1 AND "userId" = $2 ORDER BY kind`,
        [youngId, user.id],
      );
      expect(stored.rows).toEqual([
        { id: changed.id, read: false },
        { id: deadline.id, read: true },
      ]);
    });

    await test.step("removing one event leaves its organizer digest until unfollow", async () => {
      await expect(
        await request.put(event, {
          data: { subscribed: true, remindStart: true },
        }),
      ).toBeOK();
      const enabled = await request.get(notices, unreadOnly);
      expect((await enabled.json()).data).toContainEqual(
        expect.objectContaining({ youngId, kind: "event_start" }),
      );
      await expect(await request.put(event, unsubscribe)).toBeOK();
      const page = await request.get(calendar);
      await expect(page).toBeOK();
      expect((await page.json()).data).not.toContainEqual(activity);
      expect(await (await request.get(organizer)).json()).toMatchObject({
        subscribed: true,
      });
      const remaining = await request.get(notices, unreadOnly);
      expect((await remaining.json()).data).toMatchObject([{ id: digestId }]);

      await expect(await request.put(organizer, unsubscribe)).toBeOK();
      const history = await request.get(notices);
      expect((await history.json()).data).toEqual([
        { ...deadline, readAt: expect.any(String) },
        { ...singleDigest, readAt: expect.any(String) },
      ]);
      expect((await (await other.get(notices)).json()).data).toEqual(theirs);
      const saved = await db.query(
        `SELECT "userId" FROM "UserYoungEventSubscription" WHERE "youngId" = $1`,
        [youngId],
      );
      expect(saved.rows).toEqual([{ userId: peer.id }]);
    });
  } finally {
    try {
      await db.query(
        'DELETE FROM "YoungNotification" WHERE "youngId" = $1 OR "organizerId" IN ($2, $3)',
        [youngId, organizerId, singleId],
      );
      await db.query(
        `DELETE FROM "UserYoungEventSubscription" WHERE "youngId" IN
         (SELECT "youngId" FROM "YoungEvent" WHERE "organizerId" IN ($1, $2))`,
        [organizerId, singleId],
      );
      await db.query(
        'DELETE FROM "UserYoungOrganizerSubscription" WHERE "organizerId" IN ($1, $2)',
        [organizerId, singleId],
      );
      await db.query(
        'DELETE FROM "YoungEvent" WHERE "organizerId" IN ($1, $2)',
        [organizerId, singleId],
      );
      await db.query('DELETE FROM "YoungOrganizer" WHERE id IN ($1, $2)', [
        organizerId,
        singleId,
      ]);
      await db.query(
        'DELETE FROM "YoungOrganization" WHERE "sourceId" IN ($1, $2)',
        [choir, orchestra],
      );
    } finally {
      await Promise.all([db.end(), other.dispose()]);
    }
  }
});

test("overlapping reads keep each activity's reminders and revisions separate", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const moved = randomUUID();
  const missing = randomUUID();
  const ids = [moved, missing];
  const read = async () => {
    const response = await request.get("/api/workspace/young-notifications");
    await expect(response).toBeOK();
    const { data }: { data: Notice[] } = await response.json();
    return data.filter(
      (row) => row.youngId === moved || row.youngId === missing,
    );
  };
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "rawJson", "startAt")
       SELECT id, 'Rehearsal', true, '{}', now() + interval '40 minutes'
       FROM unnest($1::text[]) id`,
      [ids],
    );
    for (const id of ids) {
      const response = await request.put(
        `/api/workspace/young-event-subscriptions/${id}`,
        { data: { subscribed: true } },
      );
      await expect(response).toBeOK();
    }
    const initial = await read();
    expect(initial.map((row) => row.kind)).toEqual([
      "event_start",
      "event_start",
    ]);
    const retained = initial.find((row) => row.youngId === moved);
    await db.query(
      `UPDATE "YoungEvent" SET location = CASE WHEN "youngId" = $1 THEN 'Main hall' END,
              "sourceMissing" = ("youngId" = $2) WHERE "youngId" IN ($1, $2)`,
      ids,
    );
    const [first, second] = await Promise.all([read(), read()]);
    expect(second).toEqual(first);
    expect(first).toHaveLength(3);
    expect(first).toContainEqual(retained);
    for (const youngId of ids) {
      expect(first).toContainEqual(
        expect.objectContaining({ youngId, kind: "event_changed" }),
      );
    }

    // Restoring the exact original state is a new transition for both activities.
    await db.query(
      'UPDATE "YoungEvent" SET location = NULL, "sourceMissing" = false WHERE "youngId" = ANY($1)',
      [ids],
    );
    const restored = await read();
    expect(await read()).toEqual(restored);
    expect(restored).toEqual(expect.arrayContaining(first));
    for (const id of ids) {
      const kinds = restored
        .filter((row) => row.youngId === id)
        .map((row) => row.kind);
      expect(kinds.sort()).toEqual([
        "event_changed",
        "event_changed",
        "event_start",
      ]);
    }
    const revisions = await db.query(
      'SELECT "observedRevision" FROM "UserYoungEventSubscription" WHERE "youngId" = ANY($1)',
      [ids],
    );
    expect(revisions.rows).toEqual([
      { observedRevision: 2 },
      { observedRevision: 2 },
    ]);
  } finally {
    try {
      await db.query(
        'DELETE FROM "YoungNotification" WHERE "youngId" = ANY($1)',
        [ids],
      );
      await db.query(
        'DELETE FROM "UserYoungEventSubscription" WHERE "youngId" = ANY($1)',
        [ids],
      );
      await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = ANY($1)', [
        ids,
      ]);
    } finally {
      await db.end();
    }
  }
});
