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
    // Observe actual subscription reads in this disposable database. An
    // uncorrelated subquery records a statement, not every matching section.
    await db.query(`
      CREATE TABLE membership_reads (
        actor text DEFAULT current_setting('app.user_id', true),
        tx xid8 DEFAULT pg_current_xact_id(),
        observed_at timestamptz DEFAULT statement_timestamp()
      );
      GRANT INSERT ON membership_reads TO life_ustc_runtime;
      CREATE FUNCTION observe_membership_read() RETURNS boolean LANGUAGE sql VOLATILE AS $$
        INSERT INTO public.membership_reads DEFAULT VALUES RETURNING true
      $$;
      GRANT EXECUTE ON FUNCTION observe_membership_read() TO life_ustc_runtime;
      CREATE POLICY observe_reads ON "UserSectionSubscription"
        AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
        USING ((SELECT observe_membership_read()));
    `);
    for (const read of [
      "/_internal/home/viewer",
      "/workspace/calendar",
      "/workspace/calendar?calendarSemester=1",
      "/workspace/homeworks",
      "/workspace/subscriptions",
      "/workspace/exams",
      "/api/workspace/calendar/events?dateFrom=2026-04-27&dateTo=2026-05-06",
      "/api/workspace/overview?atTime=2026-04-27T00:00:00Z",
      "/api/workspace/overview/actionable?atTime=2026-04-27T00:00:00Z",
      "/api/workspace/homeworks?pageSize=2",
      `/api/calendar-feeds/${userId}:${token}.ics`,
      {
        query:
          "{ workspace { overview { pendingHomeworks dueSoonHomeworks } } }",
      },
      {
        query:
          "{ workspace { homeworks(page:{pageSize:2}) { items { id completionRequired } pageInfo { total } } } }",
      },
    ]) {
      await db.query("TRUNCATE membership_reads");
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
        FROM membership_reads GROUP BY actor
      `);
      expect
        .soft(rows, typeof read === "string" ? read : read.query)
        .toEqual([{ actor: userId, statements: 1, transactions: 1 }]);
    }
  } finally {
    await db.query(`
      DROP POLICY IF EXISTS observe_reads ON "UserSectionSubscription";
      DROP FUNCTION IF EXISTS observe_membership_read();
      DROP TABLE IF EXISTS membership_reads;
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
