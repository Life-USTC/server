import { expect, test } from "@playwright/test";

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
        priority: "high",
        userId: foreign.id,
      },
    });
    await expect(created).toBeOK();
    const { id } = await created.json();
    expect(
      await (await request.get("/api/workspace/todos")).json(),
    ).toMatchObject({
      todos: expect.arrayContaining([
        expect.objectContaining({
          id,
          title,
          content: "original",
          completed: false,
        }),
      ]),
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
  } finally {
    await other.dispose();
  }
});
