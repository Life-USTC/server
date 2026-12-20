import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";

type TodoBatchResult = {
  id?: string;
  todoId?: string;
  success: boolean;
  error?: { code: string } | null;
};

const api = "/api/workspace/todos";
const batch = `${api}/batch`;

test("anonymous todo reads and writes require a session", async ({
  request,
}) => {
  const id = crypto.randomUUID();
  expect((await request.get(api)).status()).toBe(401);
  expect((await request.get(`${api}/${id}`)).status()).toBe(401);
  expect(
    (await request.post(api, { data: { title: "Private task" } })).status(),
  ).toBe(401);
  expect(
    (
      await request.patch(`${api}/${id}`, { data: { completed: true } })
    ).status(),
  ).toBe(401);
  expect((await request.delete(`${api}/${id}`)).status()).toBe(401);
});

test.describe("personal todos", () => {
  const password = crypto.randomUUID();
  let passwordHash: string;
  let db: Client;
  let ownerId: string;
  let adminId: string;
  let actorsCreated = false;

  test.beforeAll(async () => {
    const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
    passwordHash = await hashPassword(password);
    db = new Client({ connectionString });
    await db.connect();
  });

  test.afterAll(async () => {
    await db?.end();
  });

  test.beforeEach(async ({ request }) => {
    actorsCreated = false;
    ownerId = crypto.randomUUID();
    adminId = crypto.randomUUID();
    // Provision only local test identities. Both sessions still use the real sign-in route.
    await db.query(
      `WITH actors AS (
         INSERT INTO "User" (id, email, "emailVerified", username, name, "isAdmin", "updatedAt")
         SELECT id, id || '@debug.local', true, 'todo' || left(replace(id, '-', ''), 20), 'Todo owner', admin, now()
         FROM (VALUES ($1::text, false), ($2::text, true)) AS users(id, admin)
         RETURNING id
       )
       INSERT INTO "Account" (id, "userId", type, provider, issuer, "providerAccountId", "updatedAt", password)
       SELECT id, id, 'credential', 'credential', 'local:credential', id, now(), $3 FROM actors`,
      [ownerId, adminId, passwordHash],
    );
    actorsCreated = true;
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email: `${ownerId}@debug.local`, password },
      }),
    ).toBeOK();
  });

  test.afterEach(async () => {
    if (!actorsCreated) return;
    // Audit references become null on deletion. Remove our own records first.
    const actors = [ownerId, adminId];
    await db.query(
      'DELETE FROM "AuditLog" WHERE "userId" = ANY($1) OR "subjectUserId" = ANY($1)',
      [actors],
    );
    await db.query('DELETE FROM "User" WHERE id = ANY($1)', [actors]);
  });

  test("an edit that loses to deletion returns the same not-found response as a retry", async ({
    request,
  }) => {
    const created = await request.post(api, {
      data: { title: "Remove before edit" },
    });
    await expect(created).toBeOK();
    const { id } = await created.json();
    const path = `${api}/${id}`;
    const update = { data: { completed: true } };
    await db.query("BEGIN");
    try {
      await db.query(`DELETE FROM "Todo" WHERE id=$1 AND "userId"=$2`, [
        id,
        ownerId,
      ]);
      const pending = request.patch(path, update);
      await expect
        .poll(
          async () =>
            (
              await db.query(`SELECT EXISTS (
        SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))
      ) AS waiting`)
            ).rows[0].waiting,
        )
        .toBe(true);
      await db.query("COMMIT");
      const lost = await pending;
      expect(lost.status()).toBe(404);
      const retry = await request.patch(path, update);
      expect(retry.status()).toBe(404);
      expect(await lost.json()).toEqual(await retry.json());
      expect((await request.get(path)).status()).toBe(404);
    } finally {
      await db.query("ROLLBACK");
    }
  });

  test("todo create, update and delete persist only for the authenticated owner", async ({
    request,
    playwright,
    baseURL,
  }) => {
    const other = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { origin: baseURL ?? "" },
    });
    try {
      await expect(
        await other.post("/api/auth/sign-in/email", {
          data: { email: `${adminId}@debug.local`, password },
        }),
      ).toBeOK();
      const title = `Todo workflow ${crypto.randomUUID()}`;
      const created = await request.post(api, {
        data: {
          title,
          content: "original",
          dueAt: "2026-03-08T02:30:00+08:00",
          priority: "high",
          userId: adminId,
        },
      });
      await expect(created).toBeOK();
      const { id } = await created.json();
      const path = `${api}/${id}`;
      expect(created.headers().location).toBe(path);
      const listed = await request.get(api);
      await expect(listed).toBeOK();
      const { todos } = await listed.json();
      expect(todos).toMatchObject([
        { id, title, content: "original", completed: false, priority: "high" },
      ]);

      const detail = await request.get(path);
      await expect(detail).toBeOK();
      expect(detail.headers()["cache-control"]).toContain("no-store");
      expect(await detail.json()).toEqual(todos[0]);

      const inaccessible = await other.get(path);
      const missing = await request.get(`${api}/${crypto.randomUUID()}`);
      expect(inaccessible.status()).toBe(404);
      expect(missing.status()).toBe(404);
      expect(await inaccessible.json()).toEqual(await missing.json());

      for (const [locale, priority] of [
        ["zh-cn", "高"],
        ["en-us", "High"],
      ]) {
        const search = await request.get("/api/search", {
          params: { scope: "workspace", q: title, locale },
        });
        await expect(search).toBeOK();
        const { groups } = await search.json();
        const group = groups.find(
          (entry: { type: string }) => entry.type === "todos",
        );
        expect(group?.items).toMatchObject([
          {
            id: `todo:${id}`,
            description: `2026-03-08 02:30 · ${priority}`,
            href: `/workspace/todos#todo=${id}`,
          },
        ]);
      }

      const foreign = await other.get("/api/search", {
        params: { scope: "workspace", q: title },
      });
      await expect(foreign).toBeOK();
      expect((await foreign.json()).groups).not.toContainEqual(
        expect.objectContaining({ type: "todos" }),
      );
      const hidden = await other.get(api);
      await expect(hidden).toBeOK();
      expect((await hidden.json()).todos).toEqual([]);
      const attempt = await other.patch(path, {
        data: { title: "foreign overwrite", completed: true },
      });
      expect(attempt.status()).toBe(404);
      expect((await other.delete(path)).status()).toBe(404);
      const denied = await other.post("/workspace/todos?/updateTodo", {
        headers: { accept: "application/json" },
        maxRedirects: 0,
        form: { expectedUserId: adminId, id, content: "foreign overwrite" },
      });
      expect(await denied.json()).toMatchObject({
        type: "failure",
        status: 400,
      });
      const unchanged = await request.get(api);
      await expect(unchanged).toBeOK();
      expect((await unchanged.json()).todos).toEqual(todos);

      const changes = {
        title: `${title} edited`,
        content: "saved",
        completed: true,
      };
      const changed = await request.patch(path, {
        data: { ...changes, dueAt: null },
      });
      await expect(changed).toBeOK();
      const { todo } = await changed.json();
      expect(todo).toMatchObject({ id, ...changes, dueAt: null });
      const updated = await request.get(path);
      await expect(updated).toBeOK();
      expect(await updated.json()).toEqual(todo);
      const completed = await request.get(api, { params: { completed: true } });
      await expect(completed).toBeOK();
      expect((await completed.json()).todos).toMatchObject([
        { id, ...changes },
      ]);
      await expect(await request.delete(path)).toBeOK();
      expect((await request.get(path)).status()).toBe(404);
      const after = await request.get(api);
      await expect(after).toBeOK();
      expect((await after.json()).todos).toEqual([]);
      await test.step("a suspended administrator can still manage private tasks", async () => {
        await db.query(
          'INSERT INTO "UserSuspension" (id, "userId") VALUES ($1, $2)',
          [crypto.randomUUID(), adminId],
        );
        const task = await other.post(api, {
          data: { title: "Other owner's task" },
        });
        await expect(task).toBeOK();
        const { id: privateId } = await task.json();
        const privatePath = `${api}/${privateId}`;
        const own = await other.get(privatePath);
        await expect(own).toBeOK();
        expect(await own.json()).toMatchObject({
          id: privateId,
          completed: false,
        });
        expect((await request.get(privatePath)).status()).toBe(404);
        const blocked = await request.patch(privatePath, {
          data: { completed: true },
        });
        expect(blocked.status()).toBe(404);
        expect((await request.delete(privatePath)).status()).toBe(404);
        const initial = await other.get(api);
        await expect(initial).toBeOK();
        expect((await initial.json()).todos).toMatchObject([
          { id: privateId, completed: false },
        ]);
        await expect(
          await other.patch(privatePath, { data: { completed: true } }),
        ).toBeOK();
        const updated = await other.get(api);
        await expect(updated).toBeOK();
        expect((await updated.json()).todos).toMatchObject([
          { id: privateId, completed: true },
        ]);
        await expect(await other.delete(privatePath)).toBeOK();
        const empty = await other.get(api);
        await expect(empty).toBeOK();
        expect((await empty.json()).todos).toEqual([]);
      });
    } finally {
      await other.dispose();
    }
  });

  test("one full batch changes tasks and withdraws reminders together, including at commit failure", async ({
    request,
  }) => {
    const ids = Array.from({ length: 100 }, () => crypto.randomUUID());
    const items = ids.map((todoId, index) => ({
      todoId,
      completed: index % 2 === 0,
    }));
    await db.query(
      `WITH tasks AS (
         INSERT INTO "Todo" (id, title, "userId", "updatedAt", "dueAt")
         SELECT id, id, $1, now(), now() + interval '2 hours' FROM unnest($2::text[]) t(id)
         RETURNING *
       )
       INSERT INTO "CampusNotification"
         (id, "userId", kind, "sourceId", title, body, "bodyEn", href, "dedupeKey", "expiresAt", "readAt")
       SELECT id, "userId", 'todo_due', id, title, '', '', '/', id, "dueAt", '2025-01-01' FROM tasks`,
      [ownerId, ids],
    );
    const state = `SELECT count(t.id)::int AS tasks,
          count(*) FILTER (WHERE t.completed)::int AS completed,
          count(*) FILTER (WHERE n."expiresAt" > now())::int AS visible,
          count(*) FILTER (WHERE n."readAt" = '2025-01-01')::int AS receipts,
          count(DISTINCT t.xmin::text)::int AS transactions
        FROM "CampusNotification" n LEFT JOIN "Todo" t ON t.id=n."sourceId"
        WHERE n."userId"=$1 AND n.kind='todo_due'`;
    try {
      // Reject just one row after the statements and their triggers have run.
      await db.query(`
        CREATE FUNCTION reject_task_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.id = TG_ARGV[0] THEN RAISE EXCEPTION 'task rejected'; END IF;
          RETURN NULL;
        END $$;
        CREATE CONSTRAINT TRIGGER reject_task_commit AFTER UPDATE ON "Todo"
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_task_commit('${ids[0]}');
      `);
      const rejected = await request.patch(batch, { data: { items } });
      expect(rejected.status()).toBe(500);
      expect((await db.query(state, [ownerId])).rows).toEqual([
        {
          tasks: 100,
          completed: 0,
          visible: 100,
          receipts: 100,
          transactions: 1,
        },
      ]);
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS reject_task_commit ON "Todo";
        DROP FUNCTION IF EXISTS reject_task_commit()`);
    }

    try {
      // Count actual inbox updates, including any accidental per-row statements.
      await db.query(`
        CREATE TABLE reminder_batches (withdrawn integer);
        CREATE FUNCTION observe_withdrawals() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          INSERT INTO public.reminder_batches SELECT count(*) FROM withdrawn;
          RETURN NULL;
        END $$;
        CREATE TRIGGER observe_withdrawals AFTER UPDATE ON "CampusNotification"
          REFERENCING NEW TABLE AS withdrawn FOR EACH STATEMENT EXECUTE FUNCTION observe_withdrawals();
      `);
      const saved = await request.patch(batch, { data: { items } });
      await expect(saved).toBeOK();
      expect((await saved.json()).results).toMatchObject(
        items.map(({ todoId, completed }) => ({
          todoId,
          success: true,
          completed,
          todo: { id: todoId, completed },
        })),
      );
      expect((await db.query(state, [ownerId])).rows).toEqual([
        {
          tasks: 100,
          completed: 50,
          visible: 50,
          receipts: 100,
          transactions: 1,
        },
      ]);
      const deleted = await request.delete(batch, { data: { ids } });
      await expect(deleted).toBeOK();
      expect((await deleted.json()).results).toEqual(
        ids.map((id) => ({ id, success: true })),
      );
      expect((await db.query(state, [ownerId])).rows).toEqual([
        { tasks: 0, completed: 0, visible: 0, receipts: 100, transactions: 0 },
      ]);
      expect(
        (await db.query("SELECT withdrawn FROM reminder_batches")).rows,
      ).toEqual([{ withdrawn: 50 }, { withdrawn: 50 }]);
    } finally {
      await db.query(`
        DROP TRIGGER IF EXISTS observe_withdrawals ON "CampusNotification";
        DROP FUNCTION IF EXISTS observe_withdrawals();
        DROP TABLE IF EXISTS reminder_batches;
      `);
    }
  });

  test("opposite task orders commit as whole batches while another editor holds the first task", async ({
    request,
  }) => {
    const ids = Array.from({ length: 20 }, () => crypto.randomUUID()).sort();
    await db.query(
      `INSERT INTO "Todo" (id, title, "userId", "updatedAt")
       SELECT id, id, $1, now() FROM unnest($2::text[]) t(id)`,
      [ownerId, ids],
    );
    await db.query("BEGIN");
    try {
      await db.query('UPDATE "Todo" SET title=$1 WHERE id=$2', [
        "Edited",
        ids[0],
      ]);
      const complete = request.patch(batch, {
        data: { items: ids.map((todoId) => ({ todoId, completed: true })) },
      });
      const reopen = request.post("/api/graphql", {
        data: {
          query: `mutation ($items: [TodoCompletionBatchItemInput!]!) {
            todoCompletionsSet(items: $items) { results { todoId success } }
          }`,
          variables: {
            items: [...ids]
              .reverse()
              .map((todoId) => ({ todoId, completed: false })),
          },
        },
      });
      const waiting = `WITH RECURSIVE queue(pid) AS (
        SELECT pg_backend_pid()
        UNION
        SELECT l.pid FROM queue q JOIN pg_locks l ON q.pid = ANY(pg_blocking_pids(l.pid))
        WHERE NOT l.granted
      ) SELECT count(*)::int - 1 AS waiting FROM queue`;
      await expect
        .poll(async () => (await db.query(waiting)).rows[0].waiting)
        .toBe(2);
      await db.query("COMMIT");
      const [rest, graphql] = await Promise.all([complete, reopen]);
      await expect(rest).toBeOK();
      await expect(graphql).toBeOK();
      expect((await rest.json()).results).toMatchObject(
        ids.map((todoId) => ({ todoId, success: true })),
      );
      expect((await graphql.json()).data.todoCompletionsSet.results).toEqual(
        [...ids].reverse().map((todoId) => ({ todoId, success: true })),
      );
      expect(
        (
          await db.query(
            `SELECT count(DISTINCT completed)::int AS states,
        count(DISTINCT xmin::text)::int AS transactions,
        count(*) FILTER (WHERE title='Edited')::int AS edits
        FROM "Todo" WHERE "userId"=$1`,
            [ownerId],
          )
        ).rows,
      ).toEqual([{ states: 1, transactions: 1, edits: 1 }]);
    } finally {
      await db.query("ROLLBACK");
    }
  });

  test("filtered pages and both overview samples agree with one owner snapshot", async ({
    request,
  }) => {
    const start = new Date(Date.now() + 2 * 86400000);
    const end = new Date(start.getTime() + 7 * 86400000);
    const ids = Array.from({ length: 7 }, () => crypto.randomUUID());
    await db.query(
      `INSERT INTO "Todo" (id, title, "userId", "updatedAt", "dueAt", completed)
       SELECT id, id, $1, now(), due, n=7
       FROM unnest($2::text[], ARRAY[
         '2001-01-01'::timestamp, $3::timestamp-interval '1 millisecond', $3,
         $4::timestamp, $4::timestamp+interval '1 millisecond', NULL, $3
       ]) WITH ORDINALITY rows(id,due,n)`,
      [ownerId, ids, start.toISOString(), end.toISOString()],
    );
    const filters = new URLSearchParams({
      completed: "false",
      dueAfter: start.toISOString(),
      dueBefore: end.toISOString(),
      pageSize: "1",
    });
    try {
      // Separate scans in one snapshot share the same statement timestamp.
      await db.query(`
        CREATE TABLE todo_reads (
          tx xid8 DEFAULT pg_current_xact_id(), observed_at timestamptz DEFAULT statement_timestamp()
        );
        GRANT INSERT ON todo_reads TO life_ustc_runtime;
        CREATE FUNCTION observe_todo_read() RETURNS boolean LANGUAGE sql VOLATILE AS $$
          INSERT INTO public.todo_reads DEFAULT VALUES RETURNING true
        $$;
        GRANT EXECUTE ON FUNCTION observe_todo_read() TO life_ustc_runtime;
        CREATE POLICY observe_todo_reads ON "Todo" AS RESTRICTIVE FOR SELECT
          TO life_ustc_runtime USING ((SELECT observe_todo_read()));
      `);
      const reads =
        "SELECT count(DISTINCT (tx, observed_at))::int AS statements FROM todo_reads";
      for (const page of [1, 2]) {
        await db.query("TRUNCATE todo_reads");
        const result = await request.get(`${api}?${filters}&page=${page}`);
        await expect(result).toBeOK();
        expect(await result.json()).toMatchObject({
          data: page === 1 ? [{ id: ids[2] }] : [],
          pagination: { page, pageSize: 1, total: 1, totalPages: 1 },
          meta: { counts: { incomplete: 6, completed: 1, overdue: 1 } },
        });
        expect((await db.query(reads)).rows).toEqual([{ statements: 1 }]);
      }
      await db.query("TRUNCATE todo_reads");
      const response = await request.get(
        `/api/workspace/overview?limit=2&atTime=${start.toISOString()}`,
      );
      await expect(response).toBeOK();
      expect(await response.json()).toMatchObject({
        counts: { todos: { incomplete: 6, completed: 1, overdue: 2 } },
        todos: { items: [{ id: ids[0] }, { id: ids[1] }] },
        dueTodos: { total: 2, items: [{ id: ids[2] }, { id: ids[3] }] },
      });
      expect((await db.query(reads)).rows).toEqual([{ statements: 1 }]);
    } finally {
      await db.query(`
        DROP POLICY IF EXISTS observe_todo_reads ON "Todo";
        DROP FUNCTION IF EXISTS observe_todo_read();
        DROP TABLE IF EXISTS todo_reads;
      `);
    }
  });

  test.describe("existing tasks", () => {
    let id: string;
    let foreignId: string;
    let title: string;
    test.beforeEach(async () => {
      id = crypto.randomUUID();
      foreignId = crypto.randomUUID();
      title = `Private task ${id}`;
      await db.query(
        `INSERT INTO "Todo" (id, "userId", title, content, priority, "dueAt", "updatedAt")
         VALUES ($1, $2, $3, 'original', 'high', '2026-03-07 18:30:00.123', now()),
                ($4, $5, 'Other task', null, 'medium', null, now())`,
        [id, ownerId, title, foreignId, adminId],
      );
    });

    test("REST batch validation rejects duplicates and out-of-range sizes before writing", async ({
      request,
    }) => {
      const read = 'SELECT * FROM "Todo" WHERE "userId" = $1';
      const original = (await db.query(read, [ownerId])).rows;
      expect(original).toMatchObject([{ id, completed: false }]);
      const missing = Array.from({ length: 100 }, () => crypto.randomUUID());
      for (const ids of [[], [id, id], [id, ` ${id} `], [id, ...missing]]) {
        const items = ids.map((todoId, index) => ({
          todoId,
          completed: index === 0,
        }));
        for (const method of ["patch", "delete"] as const) {
          const response = await request[method](batch, {
            data: method === "patch" ? { items } : { ids },
          });
          expect(response.status()).toBe(400);
          expect(await response.json()).toEqual({
            error: "Invalid batch payload",
          });
          expect((await db.query(read, [ownerId])).rows).toEqual(original);
        }
      }
      for (const ids of [missing.slice(0, 1), missing.slice(0, 2), missing]) {
        const items = ids.map((todoId) => ({ todoId, completed: true }));
        const completion = await request.patch(batch, { data: { items } });
        await expect(completion).toBeOK();
        expect(await completion.json()).toMatchObject({
          results: ids.map((todoId) => ({ todoId, success: false })),
        });
        const deletion = await request.delete(batch, { data: { ids } });
        await expect(deletion).toBeOK();
        expect(await deletion.json()).toMatchObject({
          results: ids.map((id) => ({ id, success: false })),
        });
      }
      const preserved = await request.get(api);
      await expect(preserved).toBeOK();
      expect((await preserved.json()).todos).toMatchObject([
        { id, completed: false },
      ]);
    });

    test("a stale edit cannot change even a task owned by the current session", async ({
      request,
    }) => {
      const edit = { id, title: "Unexpected replacement" };
      const url = "/workspace/todos?/updateTodo";
      for (const viewers of [
        [],
        [adminId],
        [ownerId, adminId],
        [ownerId, ownerId],
      ]) {
        const form = new URLSearchParams(edit);
        for (const viewer of viewers) form.append("expectedUserId", viewer);
        const response = await request.post(url, {
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
          },
          data: form.toString(),
          maxRedirects: 0,
        });
        expect(await response.json()).toMatchObject({
          type: "failure",
          status: 409,
        });
      }
      const result = await db.query(
        'SELECT title FROM "Todo" WHERE id=$1 AND "userId"=$2',
        [id, ownerId],
      );
      expect(result.rows).toEqual([{ title }]);
    });

    test("web and GraphQL edits preserve omitted fields and clear only explicit nulls", async ({
      request,
    }) => {
      const source = await request.get(api);
      await expect(source).toBeOK();
      const [original] = (await source.json()).todos;
      expect(original).toMatchObject({
        id,
        title,
        dueAt: "2026-03-08T02:30:00.123+08:00",
        content: "original",
        priority: "high",
      });
      const url = "/workspace/todos?/updateTodo";
      const options = {
        headers: { accept: "application/json" },
        maxRedirects: 0,
      };
      const invalidEdits: Record<string, string>[] = [
        { id },
        { id, title: " " },
        { id, priority: "" },
        { id, priority: "", title: "discard" },
        { id, priority: "invalid" },
        { id, content: "discard", dueAt: "2026-02-30T12:00" },
      ];
      for (const form of invalidEdits) {
        const result = await request.post(url, {
          ...options,
          form: { expectedUserId: ownerId, ...form },
        });
        expect(await result.json()).toMatchObject({
          type: "failure",
          status: 400,
        });
      }
      const unchanged = await request.get(api);
      await expect(unchanged).toBeOK();
      expect((await unchanged.json()).todos).toContainEqual(original);
      const edited = await request.post(url, {
        ...options,
        form: { expectedUserId: ownerId, id, priority: "low" },
      });
      const fields = {
        id,
        priority: "low",
        content: "original",
        dueAt: original.dueAt,
      };
      expect(await edited.json()).toMatchObject({
        type: "redirect",
        status: 303,
        location: "/workspace/todos",
      });
      const reprioritized = await request.get(api);
      await expect(reprioritized).toBeOK();
      expect((await reprioritized.json()).todos).toContainEqual(
        expect.objectContaining({ ...fields, title }),
      );

      const renamed = `${title} renamed`;
      for (const input of [
        { title: renamed },
        { content: null, dueAt: null },
      ]) {
        const response = await request.post("/api/graphql", {
          data: {
            query:
              "mutation ($id: ID!, $input: UpdateTodoInput!) { todoUpdate(id: $id, input: $input) { id } }",
            variables: { id, input },
          },
        });
        await expect(response).toBeOK();
        expect(await response.json()).toMatchObject({
          data: { todoUpdate: { id } },
        });
        const saved = await request.get(api);
        await expect(saved).toBeOK();
        expect((await saved.json()).todos).toContainEqual(
          expect.objectContaining({ ...fields, title: renamed, ...input }),
        );
      }
    });

    for (const transport of ["REST", "GraphQL"] as const) {
      test(`${transport} replays ordered completion and deletion without changing a foreign task`, async ({
        request,
      }) => {
        const ids = [foreignId, id, crypto.randomUUID()];
        const items = ids.map((todoId) => ({ todoId, completed: true }));
        const missing = transport === "REST" ? "not_found" : "NOT_FOUND";
        const readForeign = 'SELECT * FROM "Todo" WHERE "userId" = $1';
        const original = (await db.query(readForeign, [adminId])).rows;
        expect(original).toMatchObject([{ id: foreignId, completed: false }]);

        for (const action of ["complete", "delete"] as const) {
          const completing = action === "complete";
          const field = completing ? "todoCompletionsSet" : "todosDelete";
          const key = completing ? "todoId" : "id";
          const variables = completing ? { items } : { ids };
          const query = completing
            ? `mutation ($items: [TodoCompletionBatchItemInput!]!) {
                 todoCompletionsSet(items: $items) { results { todoId success error { code } } }
               }`
            : `mutation ($ids: [ID!]!) {
                 todosDelete(ids: $ids) { results { id success error { code } } }
               }`;
          for (const attempt of ["initial", "replay"]) {
            await test.step(`${action} · ${attempt}`, async () => {
              const response =
                transport === "REST"
                  ? await request[completing ? "patch" : "delete"](batch, {
                      data: variables,
                    })
                  : await request.post("/api/graphql", {
                      data: { query, variables },
                    });
              await expect(response).toBeOK();
              const body = await response.json();
              expect(body.errors).toBeUndefined();
              const rows: TodoBatchResult[] =
                transport === "REST" ? body.results : body.data[field].results;
              expect(
                rows.map((row) => [
                  row[key],
                  row.success,
                  row.error?.code ?? null,
                ]),
              ).toEqual(
                ids.map((target) => {
                  const success =
                    target === id && (completing || attempt === "initial");
                  return [target, success, success ? null : missing];
                }),
              );
              const owned = await request.get(api);
              await expect(owned).toBeOK();
              const { todos } = await owned.json();
              expect(todos).toMatchObject(
                completing ? [{ id, completed: true }] : [],
              );
              if (transport === "REST" && completing) {
                expect(response.headers()["cache-control"]).toBe(
                  "private, no-store",
                );
                expect(body.results[ids.indexOf(id)].todo).toEqual({
                  id,
                  title,
                  content: "original",
                  priority: "high",
                  completed: true,
                  dueAt: "2026-03-08T02:30:00.123+08:00",
                  createdAt: todos[0].createdAt,
                  updatedAt: todos[0].updatedAt,
                });
              }
              expect((await db.query(readForeign, [adminId])).rows).toEqual(
                original,
              );
            });
          }
        }
      });
    }
  });
});
