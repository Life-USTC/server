import { type APIResponse, expect, test } from "@playwright/test";

type TodoBatchResult = {
  id?: string;
  todoId?: string;
  success: boolean;
  error?: { code: string } | null;
};

test("todo create, update and delete persist only for the authenticated owner", async ({
  request,
  playwright,
  baseURL,
}) => {
  expect((await request.get("/api/workspace/todos")).status()).toBe(401);
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    const login = await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    });
    await expect(login).toBeOK();
    const { user: foreign } = await login.json();
    const title = `Todo workflow ${crypto.randomUUID()}`;
    const created = await request.post("/api/workspace/todos", {
      data: {
        title,
        content: "original",
        dueAt: "2026-03-08T02:30:00+08:00",
        priority: "high",
        userId: foreign.id,
      },
    });
    await expect(created).toBeOK();
    const { id } = await created.json();
    const { todos } = await (await request.get("/api/workspace/todos")).json();
    const original = todos.find((todo: { id: string }) => todo.id === id);
    expect(original).toMatchObject({
      id,
      title,
      content: "original",
      completed: false,
    });
    for (const [locale, priority] of [
      ["zh-cn", "高"],
      ["en-us", "High"],
    ]) {
      const search = await request.get("/api/search", {
        params: { scope: "workspace", q: title, locale },
      });
      await expect(search).toBeOK();
      expect((await search.json()).groups).toContainEqual(
        expect.objectContaining({
          type: "todos",
          items: expect.arrayContaining([
            expect.objectContaining({
              id: `todo:${id}`,
              description: `2026-03-08 02:30 · ${priority}`,
              href: `/workspace/todos#todo=${id}`,
            }),
          ]),
        }),
      );
    }
    const foreignSearch = await other.get("/api/search", {
      params: { scope: "workspace", q: title },
    });
    await expect(foreignSearch).toBeOK();
    expect((await foreignSearch.json()).groups).not.toContainEqual(
      expect.objectContaining({ type: "todos" }),
    );
    await test.step("reject repeated and whitespace-equivalent REST batch targets", async () => {
      const endpoint = "/api/workspace/todos/batch";
      for (const duplicate of [id, ` ${id} `]) {
        const ids = [id, duplicate];
        const items = ids.map((todoId, index) => ({
          todoId,
          completed: index === 0,
        }));
        for (const method of ["patch", "delete"] as const) {
          const response = await request[method](endpoint, {
            data: method === "patch" ? { items } : { ids },
          });
          expect(response.status()).toBe(400);
          expect(await response.json()).toEqual({
            error: "Invalid batch payload",
          });
          const current = await request.get("/api/workspace/todos");
          await expect(current).toBeOK();
          expect((await current.json()).todos).toContainEqual(original);
        }
      }
      const ids = [crypto.randomUUID(), crypto.randomUUID()];
      const items = ids.map((todoId) => ({ todoId, completed: true }));
      const completion = await request.patch(endpoint, { data: { items } });
      await expect(completion).toBeOK();
      expect(await completion.json()).toMatchObject({
        results: ids.map((todoId) => ({ todoId, success: false })),
      });
      const deletion = await request.delete(endpoint, { data: { ids } });
      await expect(deletion).toBeOK();
      expect(await deletion.json()).toMatchObject({
        results: ids.map((id) => ({ id, success: false })),
      });
    });
    expect(
      (await (await other.get("/api/workspace/todos")).json()).todos,
    ).not.toContainEqual(expect.objectContaining({ id }));
    for (const method of ["patch", "delete"] as const) {
      expect(
        (
          await other[method](`/api/workspace/todos/${id}`, {
            data: { title: "foreign overwrite", completed: true },
          })
        ).status(),
      ).toBe(404);
    }
    await test.step("keep omitted fields and clear only explicit nulls", async () => {
      const url = "/workspace/todos?/updateTodo";
      const options = {
        headers: { accept: "application/json" },
        maxRedirects: 0,
      };
      for (const [client, form] of [
        [other, { id, content: "foreign overwrite" }],
        [request, { id }],
        [request, { id, title: " " }],
        [request, { id, priority: "" }],
        [request, { id, priority: "", title: "discard" }],
        [request, { id, priority: "invalid" }],
        [request, { id, content: "discard", dueAt: "2026-02-30T12:00" }],
      ] as const) {
        const result = await client.post(url, { ...options, form });
        expect(await result.json()).toMatchObject({
          type: "failure",
          status: 400,
        });
      }
      const unchanged = await request.get("/api/workspace/todos");
      await expect(unchanged).toBeOK();
      expect((await unchanged.json()).todos).toContainEqual(original);
      const edited = await request.post(url, {
        ...options,
        form: { id, priority: "low" },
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
      expect(
        (await (await request.get("/api/workspace/todos")).json()).todos,
      ).toContainEqual(expect.objectContaining({ ...fields, title }));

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
        expect(
          (await (await request.get("/api/workspace/todos")).json()).todos,
        ).toContainEqual(
          expect.objectContaining({ ...fields, title: renamed, ...input }),
        );
      }
    });
    await expect(
      await request.patch(`/api/workspace/todos/${id}`, {
        data: { title: `${title} edited`, content: "saved", completed: true },
      }),
    ).toBeOK();
    expect(
      (await (await request.get("/api/workspace/todos?completed=true")).json())
        .todos,
    ).toContainEqual(
      expect.objectContaining({
        id,
        title: `${title} edited`,
        content: "saved",
        completed: true,
      }),
    );
    await expect(await request.delete(`/api/workspace/todos/${id}`)).toBeOK();
    expect(
      (await (await request.get("/api/workspace/todos")).json()).todos,
    ).not.toContainEqual(expect.objectContaining({ id }));

    await test.step("replay ordered mixed-owner todo batches through REST and GraphQL", async () => {
      const foreignTodo = await other.post("/api/workspace/todos", {
        data: { title: `Other owner's todo ${crypto.randomUUID()}` },
      });
      await expect(foreignTodo).toBeOK();
      const { id: foreignId } = await foreignTodo.json();
      const foreignList = await other.get("/api/workspace/todos");
      await expect(foreignList).toBeOK();
      const foreignRecord = (await foreignList.json()).todos.find(
        (todo: { id: string }) => todo.id === foreignId,
      );
      expect(foreignRecord).toMatchObject({ id: foreignId, completed: false });
      const verifyForeignRecord = async () => {
        const current = await other.get("/api/workspace/todos");
        await expect(current).toBeOK();
        expect((await current.json()).todos).toContainEqual(foreignRecord);
      };

      for (const transport of ["REST", "GraphQL"] as const) {
        await test.step(transport, async () => {
          const batchTodo = await request.post("/api/workspace/todos", {
            data: { title: `${transport} batch ${crypto.randomUUID()}` },
          });
          await expect(batchTodo).toBeOK();
          const { id: ownedId } = await batchTodo.json();
          const ids = [foreignId, ownedId, crypto.randomUUID()];
          const items = ids.map((todoId) => ({ todoId, completed: true }));
          const notFound = transport === "REST" ? "not_found" : "NOT_FOUND";
          const mixed = ids.map((id) => ({
            id,
            success: id === ownedId,
            error: id === ownedId ? null : notFound,
          }));

          const results = async (
            response: APIResponse,
            field: "todoCompletionsSet" | "todosDelete",
          ) => {
            await expect(response).toBeOK();
            const body = await response.json();
            expect(body.errors).toBeUndefined();
            const rows: TodoBatchResult[] =
              transport === "REST" ? body.results : body.data[field].results;
            return rows.map(({ id, todoId, success, error }) => ({
              id: id ?? todoId,
              success,
              error: error?.code ?? null,
            }));
          };

          for (const attempt of ["initial", "replay"]) {
            await test.step(`${attempt} completion`, async () => {
              const response =
                transport === "REST"
                  ? await request.patch("/api/workspace/todos/batch", {
                      data: { items },
                    })
                  : await request.post("/api/graphql", {
                      data: {
                        query: `mutation ($items: [TodoCompletionBatchItemInput!]!) {
                          todoCompletionsSet(items: $items) { results { todoId success error { code } } }
                        }`,
                        variables: { items },
                      },
                    });
              expect(await results(response, "todoCompletionsSet")).toEqual(
                mixed,
              );
              const completed = await request.get("/api/workspace/todos");
              await expect(completed).toBeOK();
              expect((await completed.json()).todos).toContainEqual(
                expect.objectContaining({ id: ownedId, completed: true }),
              );
              await verifyForeignRecord();
            });
          }

          for (const attempt of ["initial", "replay"]) {
            await test.step(`${attempt} deletion`, async () => {
              const response =
                transport === "REST"
                  ? await request.delete("/api/workspace/todos/batch", {
                      data: { ids },
                    })
                  : await request.post("/api/graphql", {
                      data: {
                        query: `mutation ($ids: [ID!]!) {
                          todosDelete(ids: $ids) { results { id success error { code } } }
                        }`,
                        variables: { ids },
                      },
                    });
              expect(await results(response, "todosDelete")).toEqual(
                attempt === "initial"
                  ? mixed
                  : ids.map((id) => ({
                      id,
                      success: false,
                      error: notFound,
                    })),
              );
              const remaining = await request.get("/api/workspace/todos");
              await expect(remaining).toBeOK();
              expect((await remaining.json()).todos).not.toContainEqual(
                expect.objectContaining({ id: ownedId }),
              );
              await verifyForeignRecord();
            });
          }
        });
      }
      await expect(
        await other.delete(`/api/workspace/todos/${foreignId}`),
      ).toBeOK();
    });
  } finally {
    await other.dispose();
  }
});
