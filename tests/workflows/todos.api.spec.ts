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
