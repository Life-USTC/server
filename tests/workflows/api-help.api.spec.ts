import { expect, test } from "@playwright/test";

test("agents discover API operations without credentials or invoking the target", async ({
  request,
  baseURL,
}) => {
  const root = await request.get("/api");
  await expect(root).toBeOK();
  expect(root.headers()["content-type"]).toContain("application/json");
  const etag = root.headers().etag;
  expect(etag).toBeTruthy();
  expect(
    (
      await request.get("/api", { headers: { "If-None-Match": etag } })
    ).status(),
  ).toBe(304);
  const index = await root.json();
  expect(index.course_url).toBe(`${baseURL}/api/catalog/courses/{jwId}`);
  expect(index.courses_url).toBe(
    `${baseURL}/api/catalog/courses{?search,page,pageSize}`,
  );
  expect(index.children).toContainEqual({
    path: "/api/catalog",
    help: `${baseURL}/api?help=%2Fapi%2Fcatalog`,
    methods: [],
  });
  const group = await request.get("/api?help=%2Fapi%2Fcatalog");
  expect((await group.json()).children).toContainEqual({
    path: "/api/catalog/courses",
    help: `${baseURL}/api?help=%2Fapi%2Fcatalog%2Fcourses`,
    methods: ["GET"],
  });
  const course = await request.get("/api/catalog/courses/9901002?locale=en-us");
  await expect(course).toBeOK();
  const link = "/api?help=%2Fapi%2Fcatalog%2Fcourses%2F%7BjwId%7D";
  expect(course.headers().link).toContain(`<${link}>; rel="service-doc"`);
  const detail = await (await request.get(link)).json();
  expect(detail.documentation_url).toBe(
    `${baseURL}/api/docs/tag/catalog-courses/GET/api/catalog/courses/%7BjwId%7D`,
  );
  expect(detail.operations.get.parameters).toContainEqual(
    expect.objectContaining({ in: "path", name: "jwId", required: true }),
  );
  expect(detail.components.schemas.courseDetailSchema).toBeDefined();

  const todos = await request.get("/api/workspace/todos");
  expect(todos.status()).toBe(401);
  expect(todos.headers().link).toContain(
    "/api?help=%2Fapi%2Fworkspace%2Ftodos",
  );
  const help = await (
    await request.get("/api?help=/api/workspace/todos")
  ).json();
  expect(help.operations.post["x-oauth-scopes"]).toContain(
    "workspace.todo:write",
  );
  expect(help.components.schemas.todoCreateRequestSchema).toBeDefined();
  expect(help.components.securitySchemes.bearerAuth).toBeDefined();
  expect(help.components.schemas.courseDetailSchema).toBeUndefined();
  const unknown = await request.get("/api?help=/api/not-a-route");
  expect(unknown.status()).toBe(404);
  expect(await unknown.json()).toEqual({ error: "Not found" });
  expect((await request.get("/api?help=/api&help=/api/mcp")).status()).toBe(
    400,
  );
  for (const path of ["/api/graphql", "/api/mcp"]) {
    const protocol = await (
      await request.get("/api", { params: { help: path } })
    ).json();
    expect(protocol.protocol.metadata).toBe(
      `/.well-known/oauth-protected-resource${path}`,
    );
  }
});
