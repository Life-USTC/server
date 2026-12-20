import { expect, test } from "@playwright/test";
import { Client } from "pg";

const subscriptions = "/api/workspace/subscriptions";
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

test("signed workspace reads membership once for the page, homework and navigation", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const userId = (await signed.json()).user.id;
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const token = crypto.randomUUID();
    await db.query('UPDATE "User" SET "calendarFeedToken"=$1 WHERE id=$2', [
      token,
      userId,
    ]);
    // Observe actual owner reads in this disposable database. An
    // uncorrelated subquery records a statement, not every matching section.
    await db.query(`
      CREATE TABLE owner_reads (
        source text,
        actor text DEFAULT current_setting('app.user_id', true),
        tx xid8 DEFAULT pg_current_xact_id(),
        observed_at timestamptz DEFAULT statement_timestamp()
      );
      GRANT INSERT ON owner_reads TO life_ustc_runtime;
      CREATE FUNCTION observe_owner_read(text) RETURNS boolean LANGUAGE sql VOLATILE AS $$
        INSERT INTO public.owner_reads(source) VALUES ($1) RETURNING true
      $$;
      GRANT EXECUTE ON FUNCTION observe_owner_read(text) TO life_ustc_runtime;
      CREATE POLICY observe_reads ON "UserSectionSubscription"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING ((SELECT observe_owner_read('membership')));
    `);
    for (const read of [
      "/_internal/home/viewer",
      "/workspace/calendar",
      "/workspace/calendar?calendarSemester=1",
      "/workspace/homeworks",
      "/workspace/subscriptions",
      "/workspace/exams",
      "/api/workspace/calendar/events?dateFrom=2026-04-27&dateTo=2026-05-06",
      "/api/workspace/overview/actionable?atTime=2026-04-27T00:00:00Z",
      "/api/workspace/homeworks?pageSize=2",
      `/api/calendar-feeds/${userId}:${token}.ics`,
      {
        query:
          "{ workspace { homeworks(page:{pageSize:2}) { items { id completionRequired } pageInfo { total } } } }",
      },
    ]) {
      await db.query("TRUNCATE owner_reads");
      const response =
        typeof read === "string"
          ? await request.get(read)
          : await request.post("/api/graphql", { data: read });
      await expect(response).toBeOK();
      if (typeof read !== "string")
        expect((await response.json()).errors).toBeUndefined();
      const { rows } = await db.query(`
        SELECT actor, count(DISTINCT (tx, observed_at))::int AS statements,
          count(DISTINCT tx)::int AS transactions
        FROM owner_reads GROUP BY actor
      `);
      expect
        .soft(rows, typeof read === "string" ? read : read.query)
        .toEqual([{ actor: userId, statements: 1, transactions: 1 }]);
    }

    // Compact counts and full samples share the owner transaction. Comments
    // belong to the sampled homework, so counts alone never need that read.
    await db.query(`
      CREATE POLICY observe_reads ON "Comment"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING ((SELECT observe_owner_read('comment')));
      CREATE POLICY observe_reads ON "Todo"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING ((SELECT observe_owner_read('todo')));
    `);
    const at = "2026-04-27T00:00:00Z";
    for (const samples of [true, false]) {
      await db.query("TRUNCATE owner_reads");
      const response = samples
        ? await request.get(`/api/workspace/overview?atTime=${at}`)
        : await request.post("/api/graphql", {
            data: {
              query: `{ workspace { overview(atTime: "${at}") { pendingHomeworks dueSoonHomeworks } } }`,
            },
          });
      await expect(response).toBeOK();
      expect((await response.json()).errors).toBeUndefined();
      const { rows } = await db.query(`
        SELECT actor, count(DISTINCT tx)::int AS transactions,
          count(DISTINCT (tx, observed_at))::int AS statements,
          array_agg(DISTINCT source ORDER BY source) AS sources
        FROM owner_reads GROUP BY actor
      `);
      expect(rows).toEqual([
        {
          actor: userId,
          transactions: 1,
          statements: 2,
          sources: samples
            ? ["comment", "membership", "todo"]
            : ["membership", "todo"],
        },
      ]);
    }
  } finally {
    await db.query(`
      DROP POLICY IF EXISTS observe_reads ON "Todo";
      DROP POLICY IF EXISTS observe_reads ON "Comment";
      DROP POLICY IF EXISTS observe_reads ON "UserSectionSubscription";
      DROP FUNCTION IF EXISTS observe_owner_read(text);
      DROP TABLE IF EXISTS owner_reads;
    `);
    await db.end();
  }
});

test("one overview keeps the same role across a concurrent change and the next sees it", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const userId = (await signed.json()).user.id;
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const {
      rows: [section],
    } = await db.query('SELECT id FROM "Section" WHERE "jwId"=9902001');
    await db.query(
      `INSERT INTO "Homework"(id,title,"updatedAt","sectionId","submissionDueAt")
      VALUES ('past-work','Older',now(),$1,now()-interval '2 days'),
             ('future-work','Later',now(),$1,now()+interval '2 days')`,
      [section.id],
    );

    // Pause the dependent homework queries after the viewer's memberships
    // have loaded. The new role becomes visible before those queries resume.
    await db.query('BEGIN; LOCK TABLE "Homework" IN ACCESS EXCLUSIVE MODE');
    const reading = request.get("/_internal/home/viewer");
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`
        SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted
          AND relation='"Homework"'::regclass
          AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`)
            ).rows[0].waiting,
        )
        .toBe(true);
      await db.query(
        `UPDATE "UserSectionSubscription" SET kind='teaching_assistant'
        WHERE "userId"=$1 AND "sectionId"=$2`,
        [userId, section.id],
      );
    } finally {
      await db.query("COMMIT");
    }

    const first = await reading;
    await expect(first).toBeOK();
    const regular = await first.json();
    const next = await request.get("/_internal/home/viewer");
    await expect(next).toBeOK();
    const teaching = await next.json();
    for (const result of [regular, teaching]) {
      expect(result.navStats.pendingHomeworksCount).toBe(
        result.overview.pendingHomeworks.length,
      );
      expect(result).not.toHaveProperty("memberships");
      expect(result.overview).not.toHaveProperty("subscriptionKinds");
    }
    expect(regular.overview.pendingHomeworks).toContainEqual(
      expect.objectContaining({
        id: "past-work",
        completionRequired: true,
      }),
    );
    expect(regular.overview.pendingHomeworks).toContainEqual(
      expect.objectContaining({
        id: "future-work",
        completionRequired: true,
      }),
    );
    expect(teaching.overview.pendingHomeworks).not.toContainEqual(
      expect.objectContaining({ id: "past-work" }),
    );
    expect(teaching.overview.pendingHomeworks).toContainEqual(
      expect.objectContaining({
        id: "future-work",
        completionRequired: false,
      }),
    );
  } finally {
    await db.end();
  }
});

test("calendar and overview isolate simultaneous viewers and exclude retired events", async ({
  baseURL,
  playwright,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const { rows } = await db.query(`
      INSERT INTO "Homework"(id,title,"updatedAt","sectionId","submissionDueAt")
      SELECT 'member-'||"jwId",code,now(),id,now()+interval '2 days'
        FROM "Section" WHERE "jwId" IN (9902001,9902002,9902006)
      RETURNING id,"sectionId"`);
    expect(rows).toHaveLength(3);
    const shared = rows.find(({ id }) => id === "member-9902001");
    await expect(
      await other.patch(subscriptions, {
        data: { sectionIds: [shared.sectionId] },
      }),
    ).toBeOK();
    await expect(
      await request.patch(`${subscriptions}/9902001`, {
        data: { kind: "teaching_assistant" },
      }),
    ).toBeOK();

    for (const [path, prefix] of [
      ["/api/workspace/calendar/events?pageSize=100", "homework-"],
      ["/api/workspace/overview?limit=10", ""],
    ]) {
      const [first, second] = await Promise.all([
        request.get(path),
        other.get(path),
      ]);
      await expect(first).toBeOK();
      await expect(second).toBeOK();
      const mine = await first.json();
      const theirs = await second.json();
      const items = prefix ? mine.data : mine.homeworks.items;
      const otherItems = prefix ? theirs.data : theirs.homeworks.items;
      expect(items).toContainEqual(
        expect.objectContaining({
          id: `${prefix}member-9902001`,
          completionRequired: false,
          ...(prefix ? { subscriptionKind: "teaching_assistant" } : {}),
        }),
      );
      expect(items).toContainEqual(
        expect.objectContaining({
          id: `${prefix}member-9902002`,
          completionRequired: true,
        }),
      );
      expect(items).not.toContainEqual(
        expect.objectContaining({ id: `${prefix}member-9902006` }),
      );
      expect(otherItems).toContainEqual(
        expect.objectContaining({
          id: `${prefix}member-9902001`,
          completionRequired: true,
          ...(prefix ? { subscriptionKind: "regular" } : {}),
        }),
      );
      expect(otherItems).not.toContainEqual(
        expect.objectContaining({ id: `${prefix}member-9902002` }),
      );
    }
  } finally {
    await other.dispose();
    await db.end();
  }
});

test("an overview keeps homework roles, visible comments and tasks together across a concurrent commit", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const userId = (await signed.json()).user.id;
  const db = new Client({ connectionString });
  await db.connect();
  const atTime = "2034-02-03T08:00:00.000Z";
  const homework = crypto.randomUUID();
  const other = crypto.randomUUID();
  const task = crypto.randomUUID();
  const url = `/api/workspace/overview?atTime=${atTime}&limit=2`;
  try {
    const {
      rows: [section],
    } = await db.query(
      `SELECT s."sectionId", s.kind FROM "UserSectionSubscription" s JOIN "Section" c
         ON c.id=s."sectionId" WHERE s."userId"=$1 AND c."jwId"=9902001`,
      [userId],
    );
    expect(section.kind).toBe("regular");
    await db.query(
      `INSERT INTO "Homework" (id,title,"sectionId","updatedAt","submissionDueAt")
        VALUES ($1,'Due now',$3,now(),$4::timestamp), ($2,'Due later',$3,now(),$4::timestamp+interval '1 day')`,
      [homework, other, section.sectionId, atTime],
    );
    await db.query(
      `INSERT INTO "Comment" (id,"rootId",body,"userId","homeworkId","updatedAt",status,visibility)
       SELECT $1||n,$1||n,'Feedback',u.id,$1,now(),state::"CommentStatus",'logged_in_only'
       FROM "User" u CROSS JOIN unnest(ARRAY['active','deleted','softbanned']) WITH ORDINALITY s(state,n)
       WHERE u.email='dev-admin@debug.local'`,
      [homework],
    );
    await db.query(
      `INSERT INTO "Todo" (id,"userId",title,"updatedAt","dueAt") VALUES ($1,$2,'Revise',now(),$3)`,
      [task, userId, atTime],
    );
    // Hold the second read while the first one's homework, catalog and
    // comment snapshot becomes stale. A new transaction would mix states.
    await db.query('BEGIN; LOCK TABLE "Todo" IN ACCESS EXCLUSIVE MODE');
    const reading = request.get(url);
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`SELECT EXISTS(
        SELECT FROM pg_locks WHERE NOT granted AND relation='"Todo"'::regclass
          AND pg_backend_pid()=ANY(pg_blocking_pids(pid))
      ) AS waiting`)
            ).rows[0].waiting,
        )
        .toBe(true);
      await db.query(
        `UPDATE "UserSectionSubscription" SET kind='teaching_assistant'
        WHERE "userId"=$1 AND "sectionId"=$2`,
        [userId, section.sectionId],
      );
      await db.query(
        `INSERT INTO "HomeworkCompletion" ("homeworkId","userId","completedAt")
        VALUES ($1,$2,now())`,
        [other, userId],
      );
      await db.query('UPDATE "Todo" SET completed=true WHERE id=$1', [task]);
      await db.query('UPDATE "Homework" SET title=$1 WHERE id=$2', [
        "Revised",
        homework,
      ]);
      await db.query(
        'UPDATE "Comment" SET status=\'deleted\' WHERE "homeworkId"=$1',
        [homework],
      );
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
    const before = await reading;
    await expect(before).toBeOK();
    expect(await before.json()).toMatchObject({
      homeworks: {
        total: 2,
        items: [
          {
            id: homework,
            title: "Due now",
            completionRequired: true,
            completion: null,
            commentCount: 1,
          },
          {
            id: other,
            completionRequired: true,
            completion: null,
            commentCount: 0,
          },
        ],
      },
      dueTodos: { total: 1, items: [{ id: task }] },
    });
    const after = await request.get(url);
    await expect(after).toBeOK();
    expect(await after.json()).toMatchObject({
      homeworks: { total: 0, items: [] },
      dueTodos: { total: 0, items: [] },
    });
    // Just before the due instant a TA can still see the edited homework.
    const earlier = await request.get(
      "/api/workspace/overview?atTime=2034-02-03T07:59:59Z&limit=2",
    );
    await expect(earlier).toBeOK();
    expect((await earlier.json()).homeworks).toMatchObject({
      total: 1,
      items: [
        {
          id: homework,
          title: "Revised",
          completionRequired: false,
          commentCount: 0,
        },
      ],
    });
  } finally {
    await db.query(
      'UPDATE "UserSectionSubscription" SET kind=\'regular\' WHERE "userId"=$1 AND "sectionId"=(SELECT id FROM "Section" WHERE "jwId"=9902001)',
      [userId],
    );
    await db.query('DELETE FROM "Comment" WHERE "homeworkId"=$1', [homework]);
    await db.query('DELETE FROM "Homework" WHERE id=ANY($1)', [
      [homework, other],
    ]);
    await db.query('DELETE FROM "Todo" WHERE id=$1', [task]);
    await db.end();
  }
});
