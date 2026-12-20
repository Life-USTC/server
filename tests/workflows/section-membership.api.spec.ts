import { expect, test } from "@playwright/test";
import { Client } from "pg";

const subscriptions = "/api/workspace/subscriptions";
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

test("subscription counts follow committed retirement and preserve existing teaching roles", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const response = await request.post("/api/auth/sign-in/email", login);
    await expect(response).toBeOK();
    const userId = (await response.json()).user.id;
    await db.query(`INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId")
      VALUES (95821,950821,'FLOW-1',1,1),(95822,950822,'FLOW-2',1,1),(95823,950823,'FLOW-3',1,1)`);
    await db.query(
      `INSERT INTO "UserSectionSubscription"("userId","sectionId",kind)
      VALUES ($1,95823,'teaching_assistant')`,
      [userId],
    );
    const state = `SELECT "sectionId",kind,"createdAt" FROM "UserSectionSubscription"
      WHERE "userId"=$1 AND "sectionId" BETWEEN 95821 AND 95823 ORDER BY "sectionId"`;
    const [teaching] = (await db.query(state, [userId])).rows;
    const data = {
      action: "add",
      semesterId: 1,
      sectionIds: [95823, 95822, 95821, 95822],
      codes: ["FLOW-1", " flow-1 ", "FLOW-2", "FLOW-3"],
    };
    // An import holds the exclusive lifecycle lock when the write resolves its input.
    await db.query(`BEGIN;
      SELECT pg_advisory_xact_lock(hashtext('life-ustc-section-lifecycle'),95822);
      UPDATE "Section" SET "retiredAt"=now() WHERE id IN (95822,95823)`);
    const pending = request.post(`${subscriptions}/batch`, { data });
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`
        SELECT EXISTS (SELECT FROM pg_locks blocked
          JOIN pg_locks earlier ON earlier.pid=blocked.pid
          WHERE NOT blocked.granted AND pg_backend_pid()=ANY(pg_blocking_pids(blocked.pid))
            AND earlier.granted AND earlier.locktype='advisory' AND earlier.mode='ShareLock'
            AND earlier.objid=95821) AS ordered`)
            ).rows[0].ordered,
        )
        .toBe(true);
    } finally {
      await db.query("COMMIT");
    }
    const added = await pending;
    await expect(added).toBeOK();
    expect(await added.json()).toMatchObject({
      matchedSectionIds: [95821],
      unmatchedSectionIds: [95823, 95822],
      matchedCodes: ["FLOW-1"],
      unmatchedCodes: ["FLOW-2", "FLOW-3"],
      addedCount: 1,
      unchangedCount: 0,
      total: 1,
    });
    const saved = (await db.query(state, [userId])).rows;
    expect(saved).toEqual([
      { sectionId: 95821, kind: "regular", createdAt: expect.any(Date) },
      teaching,
    ]);

    // A retired class remains a favorite for its existing owner only.
    const favorites = "/api/workspace/saved-items/section";
    const existing = await request.put(`${favorites}/950823`);
    await expect(existing).toBeOK();
    expect(await existing.json()).toMatchObject({ saved: true });
    expect((await request.put(`${favorites}/950822`)).status()).toBe(404);
    expect((await db.query(state, [userId])).rows).toEqual(saved);

    await db.query(`UPDATE "Section" SET "retiredAt"=NULL WHERE id=95822`);
    await db.query(`BEGIN;
      SELECT pg_advisory_xact_lock(hashtext('life-ustc-section-lifecycle'),95822);
      UPDATE "Section" SET "retiredAt"=now() WHERE id=95822`);
    const retry = request.patch(subscriptions, {
      data: { sectionIds: data.sectionIds },
    });
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`
        SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND locktype='advisory'
          AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`)
            ).rows[0].waiting,
        )
        .toBe(true);
    } finally {
      await db.query("ROLLBACK");
    }
    expect(await (await retry).json()).toMatchObject({
      addedCount: 1,
      alreadySubscribedCount: 1,
    });
    expect((await db.query(state, [userId])).rows).toEqual([
      saved[0],
      { sectionId: 95822, kind: "regular", createdAt: expect.any(Date) },
      teaching,
    ]);
    const removal = await request.post(`${subscriptions}/batch`, {
      data: { action: "remove", sectionIds: [95823, 95823] },
    });
    await expect(removal).toBeOK();
    expect(await removal.json()).toMatchObject({
      removedCount: 1,
      unchangedCount: 0,
    });
    expect(
      (await db.query(state, [userId])).rows.map((row) => row.sectionId),
    ).toEqual([95821, 95822]);
  } finally {
    await db.end();
  }
});

test("overlapping subscription retries count each addition once and roll back failed sets", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const response = await request.post("/api/auth/sign-in/email", login);
    await expect(response).toBeOK();
    const userId = (await response.json()).user.id;
    await db.query(`
      INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId")
      VALUES (95821,950821,'FLOW-1',1,1),(95822,950822,'FLOW-2',1,1);
      CREATE FUNCTION reject_second_subscription() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'second membership rejected';
        END $$;
      CREATE TRIGGER reject_add AFTER INSERT ON "UserSectionSubscription" FOR EACH ROW WHEN (NEW."sectionId"=95822) EXECUTE FUNCTION reject_second_subscription();
      CREATE TRIGGER reject_remove AFTER DELETE ON "UserSectionSubscription" FOR EACH ROW WHEN (OLD."sectionId"=95822) EXECUTE FUNCTION reject_second_subscription();
    `);
    const state = `SELECT "sectionId",kind,"createdAt" FROM "UserSectionSubscription"
      WHERE "userId"=$1 AND "sectionId" IN (95821,95822) ORDER BY "sectionId"`;
    const data = { sectionIds: [95821, 95822, 95821] };
    expect((await request.patch(subscriptions, { data })).status()).toBe(500);
    expect((await db.query(state, [userId])).rows).toEqual([]);
    await db.query('DROP TRIGGER reject_add ON "UserSectionSubscription"');
    const pair = await Promise.all([
      request.patch(subscriptions, { data }),
      request.patch(subscriptions, { data: { sectionIds: [95822, 95821] } }),
    ]);
    const counts = [];
    for (const result of pair) {
      await expect(result).toBeOK();
      const { addedCount, alreadySubscribedCount } = await result.json();
      counts.push([addedCount, alreadySubscribedCount]);
    }
    expect(counts).toEqual(
      expect.arrayContaining([
        [2, 0],
        [0, 2],
      ]),
    );
    const role = await request.patch(`${subscriptions}/950822`, {
      data: { kind: "auditor" },
    });
    await expect(role).toBeOK();
    const saved = (await db.query(state, [userId])).rows;
    expect(saved.map((row) => row.kind)).toEqual(["regular", "auditor"]);
    const replay = await request.post(`${subscriptions}/import-codes`, {
      data: { semesterId: 1, codes: ["FLOW-2", "flow-2", "FLOW-1"] },
    });
    await expect(replay).toBeOK();
    expect(await replay.json()).toMatchObject({
      addedCount: 0,
      alreadySubscribedCount: 2,
    });
    expect((await request.delete(subscriptions, { data })).status()).toBe(500);
    expect((await db.query(state, [userId])).rows).toEqual(saved);
    await db.query('DROP TRIGGER reject_remove ON "UserSectionSubscription"');
    await expect(await request.delete(subscriptions, { data })).toBeOK();
    expect((await db.query(state, [userId])).rows).toEqual([]);
  } finally {
    await db.end();
  }
});

test("a batch reports accepted and changed sections in first-request order", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const userId = (await signed.json()).user.id;
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(`INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId")
      VALUES (95821,950821,'FLOW-1',1,1),(95822,950822,'FLOW-2',1,1),(95823,950823,'FLOW-3',1,1)`);
    await db.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    await db.query("SET LOCAL ROLE life_ustc_runtime");
    const change =
      "SELECT * FROM public.change_section_subscriptions($1::integer[], $2)";
    const ids = [95823, 95821, 95823, 95822];
    const order = [95823, 95821, 95822];
    expect((await db.query(change, [ids, true])).rows).toEqual([
      { accepted_ids: order, changed_ids: order },
    ]);
    expect((await db.query(change, [ids, true])).rows).toEqual([
      { accepted_ids: order, changed_ids: [] },
    ]);
    const reversed = [...order].reverse();
    expect((await db.query(change, [reversed, false])).rows).toEqual([
      { accepted_ids: reversed, changed_ids: reversed },
    ]);
    expect((await db.query(change, [reversed, false])).rows).toEqual([
      { accepted_ids: reversed, changed_ids: [] },
    ]);
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
