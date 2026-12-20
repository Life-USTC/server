import { expect, test } from "@playwright/test";
import { Client } from "pg";

const credentials = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

test("removing school favorites updates unread reasons in one transaction for the owner", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const prefix = crypto.randomUUID();
  const [first, second, third, fourth, last] = ["a", "b", "c", "d", "e"].map(
    (k) => prefix + k,
  );
  const endpoint = `/api/workspace/young-organizer-subscriptions/school%3A${first}`;
  const remove = { data: { subscribed: false } };
  await db.connect();
  try {
    const login = await request.post("/api/auth/sign-in/email", credentials);
    await expect(login).toBeOK();
    const { user } = await login.json();
    const {
      rows: [peer],
    } = await db.query('SELECT id FROM "User" WHERE id<>$1 LIMIT 1', [user.id]);
    await db.query(
      `INSERT INTO "YoungOrganization" ("sourceId", name, "nameObservedAt", "nameSourceYoungId")
       VALUES ($1, 'Shared', now(), $1)`,
      [third],
    );
    await db.query(
      `INSERT INTO "UserYoungSchoolOrganizerFavorite" ("userId","organizerId","sourceId",name)
       SELECT owner,'school:'||source,source,label FROM (VALUES
         ($1,$3,'First'),($1,$4,'Second'),($1,$5,'Old label'),
         ($1,$6,'Shared'),($1,$7,'Z'),($2,$3,'Peer')
       ) f(owner,source,label)`,
      [user.id, peer.id, first, second, third, fourth, last],
    );
    await db.query(
      `INSERT INTO "YoungNotification" (id,"userId",kind,title,body,"dedupeKey","schoolOrganizerSourceIds","readAt")
       SELECT $1||suffix,owner,kind,'Activity','Unchanged',$1||suffix,ids,seen FROM (VALUES
         ('both',$2,'organizer_digest',ARRAY[$4,$5],NULL::timestamp),
         ('many',$2,'organizer_digest',ARRAY[$4,$5,$8,$6,$6,$7],NULL),
         ('single',$2,'organizer_digest',ARRAY[$4],NULL),
         ('history',$2,'organizer_digest',ARRAY[$4],now()::timestamp),
         ('event',$2,'event_start',ARRAY[$4],NULL),
         ('other',$3,'organizer_digest',ARRAY[$4],NULL)
       ) n(suffix,owner,kind,ids,seen)`,
      [prefix, user.id, peer.id, first, second, third, fourth, last],
    );
    const read = async () => {
      const { rows } = await db.query(
        `SELECT substr(id, length($1)+1) AS key, body, "schoolOrganizerSourceIds" AS ids
         FROM "YoungNotification" WHERE id LIKE $1||'%'`,
        [prefix],
      );
      return Object.fromEntries(
        rows.map(({ key, body, ids }) => [key, { body, ids }]),
      );
    };
    const before = await read();
    expect(Object.keys(before)).toHaveLength(6);

    // An error updating one shared digest must also roll back deletion of
    // single-reason digests and the favorite itself.
    await db.query(`ALTER TABLE "YoungNotification" ADD CONSTRAINT reject_digest_edit
                    CHECK (body <> 'Second') NOT VALID`);
    expect((await request.put(endpoint, remove)).status()).toBe(500);
    await db.query(
      'ALTER TABLE "YoungNotification" DROP CONSTRAINT reject_digest_edit',
    );
    const state = await request.get(endpoint);
    await expect(state).toBeOK();
    expect((await state.json()).subscribed).toBe(true);
    expect(await read()).toEqual(before);
    await expect(await request.put(endpoint, remove)).toBeOK();
    const unchanged = {
      event: before.event,
      history: before.history,
      other: before.other,
    };
    expect(await read()).toEqual({
      ...unchanged,
      both: { body: "Second", ids: [second] },
      many: { body: "Second · Shared · Z", ids: [second, third, fourth, last] },
    });

    // A single restricted bulk delete includes a peer's source in its
    // predicate. Only our two remaining matching favorites can be removed.
    await db.query("BEGIN; SET LOCAL ROLE life_ustc_runtime");
    await db.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    const deleted = await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId"=ANY($1::text[])',
      [[first, second, last]],
    );
    expect(deleted.rowCount).toBe(2);
    await db.query("COMMIT");
    expect(await read()).toEqual({
      ...unchanged,
      many: { body: "Shared", ids: [third, fourth] },
    });
  } finally {
    await db.query("ROLLBACK");
    await db.query(
      'ALTER TABLE "YoungNotification" DROP CONSTRAINT IF EXISTS reject_digest_edit',
    );
    await db.query(`DELETE FROM "YoungNotification" WHERE id LIKE $1||'%'`, [
      prefix,
    ]);
    await db.query(
      `DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId" LIKE $1||'%'`,
      [prefix],
    );
    await db.query('DELETE FROM "YoungOrganization" WHERE "sourceId"=$1', [
      third,
    ]);
    await db.end();
  }
});

test("a concurrent read receipt keeps the original organizer digest when a favorite is removed", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = crypto.randomUUID();
  await db.connect();
  try {
    const login = await request.post("/api/auth/sign-in/email", credentials);
    await expect(login).toBeOK();
    const { user } = await login.json();
    await db.query(
      `INSERT INTO "UserYoungSchoolOrganizerFavorite" ("userId","organizerId","sourceId",name)
       VALUES ($1,'school:'||$2,$2,'Original')`,
      [user.id, id],
    );
    await db.query(
      `INSERT INTO "YoungNotification" (id,"userId",kind,title,body,"dedupeKey","schoolOrganizerSourceIds")
       VALUES ($1,$2,'organizer_digest','Activity','Original',$1,ARRAY[$1])`,
      [id, user.id],
    );
    await db.query("BEGIN");
    await db.query(
      'UPDATE "YoungNotification" SET "readAt"=now() WHERE id=$1',
      [id],
    );
    const pending = request.put(
      `/api/workspace/young-organizer-subscriptions/school%3A${id}`,
      {
        data: { subscribed: false },
      },
    );
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(
                `SELECT EXISTS(SELECT FROM pg_locks WHERE NOT granted
          AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`,
              )
            ).rows[0].waiting,
        )
        .toBe(true);
    } finally {
      await db.query("COMMIT");
    }
    await expect(await pending).toBeOK();
    const saved = await db.query(
      `SELECT "schoolOrganizerSourceIds" AS ids, body, "readAt" IS NOT NULL AS seen
       FROM "YoungNotification" WHERE id=$1`,
      [id],
    );
    expect(saved.rows).toEqual([{ ids: [id], body: "Original", seen: true }]);
  } finally {
    await db.query("ROLLBACK");
    await db.query('DELETE FROM "YoungNotification" WHERE id=$1', [id]);
    await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId"=$1',
      [id],
    );
    await db.end();
  }
});
