import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

type Notice = {
  id: string;
  kind: string;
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
  const digestId = randomUUID();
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
       VALUES ($1, 'Campus choir', $1)`,
      [organizerId],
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
    // Existing digests belong to a follow, independently of individual reminders.
    await db.query(
      `INSERT INTO "YoungNotification" (id, "userId", "organizerId", kind, title, body, "dedupeKey")
       VALUES ($1, $2, $3, 'organizer_digest', 'Campus choir', 'Upcoming rehearsals', $1)`,
      [digestId, user.id, organizerId],
    );

    for (const actor of [request, other]) {
      await expect(await actor.put(event, subscribe)).toBeOK();
      const page = await actor.get(calendar);
      await expect(page).toBeOK();
      expect((await page.json()).data).toContainEqual(activity);
    }
    const mine = await request.get(notices);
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
        const refresh = await request.get(notices);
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
        'DELETE FROM "YoungNotification" WHERE "youngId" = $1 OR "organizerId" = $2',
        [youngId, organizerId],
      );
      await db.query(
        'DELETE FROM "UserYoungEventSubscription" WHERE "youngId" = $1',
        [youngId],
      );
      await db.query(
        'DELETE FROM "UserYoungOrganizerSubscription" WHERE "organizerId" = $1',
        [organizerId],
      );
      await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = $1', [
        youngId,
      ]);
      await db.query('DELETE FROM "YoungOrganizer" WHERE id = $1', [
        organizerId,
      ]);
    } finally {
      await Promise.all([db.end(), other.dispose()]);
    }
  }
});
