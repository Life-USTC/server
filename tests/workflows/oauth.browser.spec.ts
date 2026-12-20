import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { decodeJwt } from "jose";
import { Client as PostgresClient } from "pg";
import { z } from "zod";

test("authorize a client with PKCE, use personal and community MCP tools and revoke access", async ({
  page,
  browser,
  request,
  baseURL,
  playwright,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: {
        email: "dev-user@debug.local",
        password: "dev-debug-password",
      },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const resource = `${baseURL}/api/mcp`;
  const redirectURI = `${baseURL}/`;
  const clientName = `Workflow ${crypto.randomUUID()}`;
  const scope = [
    "openid",
    "profile",
    "workspace.todo:write",
    "workspace.overview:read",
    "workspace.calendar:read",
    "workspace.subscription:write",
    "workspace.schedule:read",
    "workspace.exam:read",
    "workspace.homework:write",
    "workspace.upload:write",
    "workspace.young-subscription:read",
    "workspace.young-subscription:write",
    "community.section-homework:write",
    "community.comment:write",
  ].join(" ");
  const registration = await page.request.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: clientName,
      redirect_uris: [redirectURI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
      scope,
    },
  });
  await expect(registration).toBeOK();
  const { client_id: clientId } = await registration.json();
  await page.goto(`/oauth/authorize?client_id=${encodeURIComponent(clientId)}`);
  await expect(
    page.getByRole("heading", { name: "Authorization request unavailable" }),
  ).toBeVisible();

  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  const state = crypto.randomUUID();
  await expect(
    await page.request.post("/api/auth/sign-out", { data: {} }),
  ).toBeOK();
  const authorization = await page.request.get("/api/auth/oauth2/authorize", {
    params: {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectURI,
      scope,
      state,
      prompt: "consent",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource,
      callbackUrl: "/terms",
      error: "oauth_extension_value",
    },
    maxRedirects: 0,
  });
  expect(authorization.status()).toBe(302);
  const signInUrl = new URL(authorization.headers().location);
  expect(signInUrl.pathname).toBe("/account/sign-in");
  const debugSignIn = page.getByRole("button", {
    name: /Debug User \(Dev\)|调试用户/,
  });
  await page.goto(signInUrl.href);
  await expect(
    page.getByRole("heading", { name: "Sign In", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "After signing in, you can review and choose the app’s permissions.",
    ),
  ).toBeVisible();
  await debugSignIn.click();
  await expect(page).toHaveURL((url) => url.pathname === "/oauth/authorize");
  await expect(
    page.getByRole("heading", { name: `Authorize ${clientName}` }),
  ).toBeVisible();
  const consentUrl = new URL(page.url());
  const signedNames = signInUrl.searchParams.getAll("ba_param");
  expect(signedNames.length).toBeGreaterThan(1);
  expect(consentUrl.searchParams.getAll("ba_param")).toEqual(signedNames);
  expect(consentUrl.searchParams.get("callbackUrl")).toBe("/terms");
  expect(consentUrl.searchParams.get("error")).toBe("oauth_extension_value");

  const allow = page.getByRole("button", { name: /allow|允许|授权/i });
  const testDatabaseUrl = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error("The OAuth workflow needs its isolated database URL");
  }

  await test.step("resume consent after the session ages while the form is open", async () => {
    const sessionResponse = await page.request.get("/api/auth/get-session");
    await expect(sessionResponse).toBeOK();
    const { session } = z
      .object({ session: z.object({ id: z.string() }) })
      .parse(await sessionResponse.json());
    const database = new PostgresClient({ connectionString: testDatabaseUrl });
    await database.connect();
    try {
      const result = await database.query(
        'UPDATE "Session" SET "createdAt" = NOW() - INTERVAL \'16 minutes\' WHERE id = $1',
        [session.id],
      );
      expect(result.rowCount).toBe(1);
    } finally {
      await database.end();
    }
    await allow.click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/account/sign-in" &&
        url.searchParams.get("reauth") === "1",
    );
    const signIn = new URL(page.url());
    expect(signIn.searchParams.get("callbackUrl")).toBe(
      consentUrl.pathname + consentUrl.search,
    );
    await expect(
      page.getByRole("heading", { name: "Sign In", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "After signing in, you’ll return to this authorization request.",
      ),
    ).toBeVisible();
    await debugSignIn.click();
    await expect(page).toHaveURL(consentUrl.href);
    await expect(allow).toBeVisible();
  });
  await page
    .getByRole("checkbox", { name: "View your profile information" })
    .uncheck();
  await allow.click();
  await page.waitForURL(
    (url) => url.pathname === "/" && url.searchParams.has("code"),
  );
  const callback = new URL(page.url());
  expect(callback.searchParams.get("state")).toBe(state);
  const tokenResponse = await page.request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      code: callback.searchParams.get("code") ?? "",
      code_verifier: verifier,
      redirect_uri: redirectURI,
      resource,
    },
  });
  await expect(tokenResponse).toBeOK();
  const { access_token: token } = await tokenResponse.json();
  const created = await page.request.post("/api/workspace/todos", {
    data: { title: `OAuth workflow ${crypto.randomUUID()}` },
  });
  await expect(created).toBeOK();
  const todo = await created.json();
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(resource), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    await test.step("REST and MCP share upload pages and quota", async () => {
      for (const pageNumber of [1, 2, 99]) {
        const response = await page.request.get("/api/workspace/uploads", {
          params: { page: pageNumber, pageSize: 2 },
        });
        await expect(response).toBeOK();
        const result = await client.callTool({
          name: "workspace_upload_list",
          arguments: { page: pageNumber, limit: 2, mode: "full" },
        });
        const body = await response.json();
        expect(result.structuredContent).toMatchObject({
          success: true,
          ...body,
          data: body.data.map((upload: { createdAt: string }) => ({
            ...upload,
            createdAtMs: Date.parse(upload.createdAt),
          })),
        });
      }
    });
    await test.step("personal overview samples agree across REST and OAuth MCP", async () => {
      const args = {
        atTime: "2026-05-01T03:00:00Z",
        limit: 2,
        locale: "en-us",
      };
      const response = await page.request.get("/api/workspace/overview", {
        params: args,
      });
      await expect(response).toBeOK();
      const { counts, dueTodos, homeworks, exams, schedules } =
        await response.json();
      expect(schedules.items).toHaveLength(2);
      expect(homeworks.items).toHaveLength(2);
      expect(exams.items).toHaveLength(2);
      const overview = {
        pendingTodosCount: counts.todos.incomplete,
        pendingHomeworksCount: counts.pendingHomeworks,
        todaySchedulesCount: counts.todaySchedules,
        upcomingExamsCount: counts.upcomingExams,
      };
      // MCP represents exam dates as campus dates and deadlines in milliseconds.
      const full = {
        dueTodos: dueTodos.items,
        dueHomeworks: homeworks.items,
        upcomingExams: exams.items.map((exam: { examDate: string }) => ({
          ...exam,
          examDate: exam.examDate.slice(0, 10),
        })),
      };
      const identity = ({ id }: { id: string | number }) => ({ id });
      const compact = {
        dueTodos: dueTodos.items.map(
          ({ id, dueAt }: { id: string; dueAt: string }) => ({
            id,
            dueAtMs: Date.parse(dueAt),
          }),
        ),
        dueHomeworks: homeworks.items.map(identity),
        upcomingExams: exams.items.map(identity),
      };
      for (const mode of ["default", "full"]) {
        const read = await client.callTool({
          name: "workspace_overview_get",
          arguments: { ...args, mode },
        });
        expect(read.isError).not.toBe(true);
        expect(read.structuredContent).toMatchObject({
          overview,
          samples: mode === "full" ? full : compact,
        });
      }
    });
    await test.step("favorite a school organizer using its canonical MCP identity", async () => {
      const organizerId = "school:fixture-young-organizer-a";
      const tool = "workspace_young_organizer_subscription_set";
      const read = {
        name: "workspace_young_organizer_subscription_get",
        arguments: { organizerId, mode: "full" },
      };
      const original = z
        .object({
          organizerId: z.literal(organizerId),
          subscribed: z.boolean(),
        })
        .parse((await client.callTool(read)).structuredContent);
      try {
        const added = await client.callTool({
          name: tool,
          arguments: { organizerId, subscribed: true, mode: "full" },
        });
        expect(added.structuredContent).toEqual({
          success: true,
          organizerId,
          subscribed: true,
        });
        const list = await client.callTool({
          name: "workspace_young_organizer_subscription_list",
          arguments: { mode: "full" },
        });
        expect(list.structuredContent).toMatchObject({
          data: expect.arrayContaining([
            expect.objectContaining({
              organizerId,
              organizer: { id: organizerId, name: "Organizer A" },
            }),
          ]),
        });
      } finally {
        const restored = await client.callTool({
          name: tool,
          arguments: { ...original, mode: "full" },
        });
        expect(restored.structuredContent).toEqual({
          success: true,
          ...original,
        });
      }
    });
    const todoList = {
      name: "workspace_todo_list",
      arguments: { mode: "full" },
    };
    const tasks = await client.callTool(todoList);
    expect(tasks.isError).not.toBe(true);
    expect(JSON.stringify(tasks)).toContain(todo.id);
    await test.step("recover from missing records and invalid dates without changing the workspace", async () => {
      const names = new Set(
        (await client.listTools()).tools.map((tool) => tool.name),
      );
      const sectionJwId = 9902001;
      const homeworkList = {
        name: "community_section_homework_list",
        arguments: { sectionJwId, mode: "full" },
      };
      const subscriptions = {
        name: "workspace_subscription_list",
        arguments: { mode: "full" },
      };
      const homework = await client.callTool(homeworkList);
      const enrolled = await client.callTool(subscriptions);
      expect(homework.structuredContent).toMatchObject({
        success: true,
        found: true,
      });
      expect(enrolled.structuredContent).toMatchObject({
        success: true,
        sections: expect.arrayContaining([
          expect.objectContaining({ jwId: sectionJwId }),
        ]),
      });

      const id = crypto.randomUUID();
      const jwId = 2_147_483_647;
      const marker = "synthetic-date-marker";
      const invalidDate = `Bearer ${marker}`;
      const reversed = {
        submissionStartAt: "2031-05-08",
        submissionDueAt: "2031-05-06",
      };
      const failure = z.object({
        success: z.literal(false),
        error: z.string(),
        message: z.string().trim().min(1),
        hint: z.string().trim().min(1).optional(),
      });
      for (const [name, input, error = "not_found"] of [
        ["catalog_course_get", { jwId }],
        ["catalog_teacher_get", { id: jwId }],
        ["catalog_section_get", { jwId }],
        ["catalog_section_schedule_list", { sectionJwId: jwId }],
        ["catalog_section_exam_list", { sectionJwId: jwId }],
        ["catalog_section_calendar_feed_get", { jwId }],
        ["catalog_bus_route_get", { routeId: jwId }],
        ["catalog_young_event_get", { youngId: id }],
        ["catalog_young_organizer_get", { organizerId: id }],
        ["workspace_todo_update", { id, title: "Edit" }],
        ["workspace_todo_delete", { id }],
        ["workspace_subscription_kind_update", { jwId, kind: "auditor" }],
        [
          "workspace_homework_completion_set",
          { homeworkId: id, completed: true },
        ],
        ["community_section_homework_list", { sectionJwId: jwId }],
        [
          "community_section_homework_update",
          { homeworkId: id, title: "Edit" },
        ],
        ["community_comment_get", { commentId: id }],
        [
          "workspace_todo_create",
          { title: id, dueAt: invalidDate },
          "invalid_date",
        ],
        ["workspace_schedule_list", { dateFrom: invalidDate }, "invalid_date"],
        ["workspace_exam_list", { dateTo: invalidDate }, "invalid_date"],
        [
          "workspace_calendar_event_list",
          { dateFrom: "2031-05-08" },
          "invalid_range",
        ],
        [
          "community_section_homework_create",
          { sectionJwId, title: id, ...reversed },
          "invalid_dates",
        ],
        [
          "community_section_homework_update",
          { homeworkId: id, ...reversed },
          "date",
        ],
      ] as const) {
        for (const mode of ["default", "full"]) {
          const label = `${name} (${mode}, ${error})`;
          const response = await client.callTool({
            name,
            arguments: { ...input, mode },
          });
          expect(response.isError, label).toBe(true);
          expect(JSON.stringify(response), label).not.toContain(marker);
          const issue = failure.parse(response.structuredContent);
          expect(issue.error, label).toBe(error);
          expect(response.content, label).toEqual([
            { type: "text", text: JSON.stringify(response.structuredContent) },
          ]);
          const guidance = `${issue.message} ${issue.hint ?? ""}`;
          for (const tool of guidance.match(
            /\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b/g,
          ) ?? []) {
            expect(names.has(tool), `${label} refers to ${tool}`).toBe(true);
          }
        }
      }
      for (const [read, before] of [
        [todoList, tasks],
        [homeworkList, homework],
        [subscriptions, enrolled],
      ] as const) {
        const after = await client.callTool(read);
        expect(after.structuredContent, read.name).toEqual(
          before.structuredContent,
        );
      }
    });
    await test.step("preserve or clear the selected todo fields", async () => {
      const details = {
        content: "Session notes",
        dueAt: "2027-03-09T15:35:53+08:00",
      };
      for (const patch of [
        details,
        { priority: "high" },
        { content: null, dueAt: null },
      ]) {
        const update = await client.callTool({
          name: "workspace_todo_update",
          arguments: { id: todo.id, mode: "full", ...patch },
        });
        expect(update.structuredContent).toMatchObject({
          success: true,
          todo: { id: todo.id, ...details, ...patch },
        });
      }
    });
    await test.step("correct invalid GraphQL variables without copying submitted values", async () => {
      const document = `mutation TodoUpdate($id: ID!, $input: UpdateTodoInput!) {
        todoUpdate(id: $id, input: $input) { id }
      }`;
      const operationId = "workspace.todo.update.v1";
      const target = `/api/workspace/todos/${todo.id}`;
      const before = await page.request.get(target);
      await expect(before).toBeOK();
      const marker = `private-draft-${crypto.randomUUID()}`;
      for (const [input, hint] of [
        [{ dueAt: marker }, /\$input\.dueAt.*ISO 8601.*timezone/],
        [{ title: { draft: marker } }, /\$input\.title.*String/],
        [{ priority: marker }, /\$input\.priority.*TodoPriority/],
        [{ title: marker, extra: true }, /\$input.*UpdateTodoInput/],
      ] as const) {
        const variables = { id: todo.id, input };
        const response = await page.request.post("/api/graphql", {
          data: { query: document, variables },
        });
        expect(response.status()).toBe(400);
        const body = await response.json();
        expect(JSON.stringify(body)).not.toContain(marker);
        expect(body.errors).toMatchObject([
          { message: expect.stringMatching(hint) },
        ]);
        const message = body.errors[0].message;
        for (const source of [{ document }, { operationId }]) {
          const result = await client.callTool({
            name: "graphql_operation_run",
            arguments: { ...source, variables, confirmed: true },
          });
          expect(result.isError).toBe(true);
          expect(JSON.stringify(result)).not.toContain(marker);
          expect(result.structuredContent).toMatchObject(
            "operationId" in source
              ? { success: false, error: "BAD_USER_INPUT", message }
              : { success: false, errors: [{ message }] },
          );
        }
      }
      const batch = await client.callTool({
        name: "graphql_operation_run",
        arguments: {
          operationId: "workspace.todo.completions.set.v1",
          confirmed: true,
          variables: { items: [{ todoId: todo.id, completed: marker }] },
        },
      });
      expect(batch.structuredContent).toMatchObject({
        success: false,
        error: "BAD_USER_INPUT",
        message: expect.stringMatching(/\$items\[0\]\.completed.*Boolean/),
      });
      expect(JSON.stringify(batch)).not.toContain(marker);
      const after = await page.request.get(target);
      await expect(after).toBeOK();
      expect(await after.json()).toEqual(await before.json());

      const corrected = await client.callTool({
        name: "graphql_operation_run",
        arguments: {
          operationId,
          confirmed: true,
          variables: { id: todo.id, input: { priority: "LOW" } },
        },
      });
      expect(corrected.structuredContent).toMatchObject({
        success: true,
        data: { todoUpdate: { id: todo.id } },
      });
      const saved = await page.request.get(target);
      await expect(saved).toBeOK();
      expect(await saved.json()).toMatchObject({ priority: "low" });
    });
    await test.step("page through personal deadlines with a stable window", async () => {
      const todoIds: string[] = [];
      try {
        for (const dueAt of [
          "2031-06-11T09:00:00+08:00",
          "2031-06-12T10:00:00+08:00",
        ]) {
          const created = await client.callTool({
            name: "workspace_todo_create",
            arguments: { title: `Deadline ${crypto.randomUUID()}`, dueAt },
          });
          expect(created.isError).not.toBe(true);
          const { id } = z
            .object({ id: z.string() })
            .parse(created.structuredContent);
          todoIds.push(id);
        }
        const first = await client.callTool({
          name: "workspace_deadline_list",
          arguments: { atTime: "2031-06-11", limit: 1 },
        });
        expect(first.isError).not.toBe(true);
        expect(first.structuredContent).toMatchObject({
          total: 2,
          pagination: { page: 1, pageSize: 1, total: 2, totalPages: 2 },
          hint: expect.stringContaining("range.fromMs"),
          timeHint: expect.stringContaining("UTC+8"),
          range: {
            timeZone: "Asia/Shanghai",
            fromMs: Date.parse("2031-06-11T00:00:00+08:00"),
          },
          deadlines: [
            {
              type: "todo_due",
              atMs: Date.parse("2031-06-11T09:00:00+08:00"),
              payload: { id: todoIds[0] },
            },
          ],
        });
        expect(first.structuredContent).not.toHaveProperty(
          "deadlines.0.payload.content",
        );
        expect(first.structuredContent).not.toHaveProperty("range.from");
        expect(first.structuredContent).not.toHaveProperty("deadlines.0.at");
        const { range } = z
          .object({
            range: z.object({
              fromMs: z.number().int(),
              toMs: z.number().int(),
            }),
          })
          .parse(first.structuredContent);
        const second = await client.callTool({
          name: "workspace_deadline_list",
          arguments: { atTime: range.fromMs, page: 2, limit: 1, mode: "full" },
        });
        expect(second.isError).not.toBe(true);
        expect(second.structuredContent).toMatchObject({
          range,
          total: 2,
          pagination: { page: 2, pageSize: 1, total: 2, totalPages: 2 },
          deadlines: [
            {
              type: "todo_due",
              at: "2031-06-12T10:00:00+08:00",
              atMs: Date.parse("2031-06-12T10:00:00+08:00"),
              payload: { id: todoIds[1] },
            },
          ],
        });
        expect(second.structuredContent).toHaveProperty(
          "deadlines.0.payload.content",
          null,
        );
        const invalid = await client.callTool({
          name: "workspace_deadline_list",
          arguments: { atTime: "invalid-date" },
        });
        expect(invalid).toMatchObject({
          isError: true,
          structuredContent: { success: false, error: "invalid_date" },
        });
      } finally {
        for (const id of todoIds) {
          const deleted = await client.callTool({
            name: "workspace_todo_delete",
            arguments: { id },
          });
          expect(deleted.structuredContent).toMatchObject({ success: true });
        }
      }
      const after = await client.callTool({
        name: "workspace_deadline_list",
        arguments: { atTime: "2031-06-11" },
      });
      expect(after.structuredContent).toMatchObject({
        total: 0,
        deadlines: [],
      });
    });
    await test.step("represent a dated exam with unknown clock times in MCP and ICS", async () => {
      const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
      if (!connectionString)
        throw new Error("The calendar workflow requires a private database");
      const database = new PostgresClient({ connectionString });
      await database.connect();
      try {
        const {
          rows: [exam],
        } = await database.query<{ id: number }>(
          `INSERT INTO "Exam" ("jwId", "sectionId", "examDate") VALUES (9904999, 1, '2026-05-10') RETURNING id`,
        );
        try {
          const bounds = { dateFrom: "2026-05-10", dateTo: "2026-05-10" };
          for (const mode of ["default", "full"] as const) {
            const calendar = await client.callTool({
              name: "workspace_calendar_event_list",
              arguments: { ...bounds, mode },
            });
            expect(calendar.isError).not.toBe(true);
            expect(calendar.structuredContent).toMatchObject({
              events: expect.arrayContaining([
                expect.objectContaining({
                  type: "exam",
                  atMs: null,
                  endsAtMs: null,
                  payload: expect.objectContaining({
                    id: exam.id,
                    examDate: "2026-05-10",
                  }),
                }),
              ]),
            });
          }
          const feed = await request.get(
            "/api/catalog/sections/9902002/calendar.ics",
          );
          await expect(feed).toBeOK();
          const unknown = (await feed.text())
            .replace(/\r\n[ \t]/g, "")
            .split("BEGIN:VEVENT")
            .find((event) =>
              event.includes(
                `UID:https://life-ustc.tiankaima.dev/exam/${exam.id}\r\n`,
              ),
            );
          expect(unknown).toContain("DTSTART;VALUE=DATE:20260510");
          expect(unknown).toContain("TRANSP:TRANSPARENT");
          expect(unknown).toMatch(/考试时间待定|Exam time TBD/);
        } finally {
          await database.query('DELETE FROM "Exam" WHERE id = $1', [exam.id]);
        }
      } finally {
        await database.end();
      }
    });
    await test.step("keep calendar identities and public fields consistent across modes", async () => {
      const read = async (mode: "default" | "full") => {
        const result = await client.callTool({
          name: "workspace_calendar_event_list",
          arguments: {
            dateFrom: "2026-02-01",
            dateTo: "2026-05-12",
            locale: "en-us",
            mode,
          },
        });
        expect(result.isError).not.toBe(true);
        const { events } = z
          .object({
            events: z.array(
              z.object({
                type: z.string(),
                payload: z.looseObject({
                  id: z.union([z.number(), z.string()]),
                }),
              }),
            ),
          })
          .parse(result.structuredContent);
        for (const { type, payload } of events) {
          if (type !== "schedule" && type !== "exam") continue;
          const section = z
            .looseObject({
              course: z.looseObject({ namePrimary: z.string().min(1) }),
            })
            .parse(payload.section);
          expect(section).not.toHaveProperty("officialProfile");
          expect(section.course).not.toHaveProperty("officialProfile");
          if (mode === "default") {
            expect(section.course).not.toHaveProperty("categoryLabel");
            expect(section.course).not.toHaveProperty("educationLevelLabel");
          } else {
            expect(section.course).toHaveProperty("category");
            expect(section.course).toHaveProperty("educationLevel");
          }
        }
        expect(events).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ type: "exam" }),
            expect.objectContaining({ type: "homework_due" }),
            expect.objectContaining({
              type: "schedule",
              payload: expect.objectContaining({
                room: expect.objectContaining({ namePrimary: "Room 101" }),
              }),
            }),
          ]),
        );
        return events.map(({ type, payload }) => [type, payload.id]);
      };
      expect(await read("default")).toEqual(await read("full"));
    });
    await test.step("compare the signed academic lists with the same owner's REST pages", async () => {
      for (const [name, key, path] of [
        ["workspace_schedule_list", "schedules", "schedules?limit=2"],
        ["workspace_exam_list", "exams", "exams?pageSize=2"],
        ["workspace_homework_list", "homeworks", "homeworks?pageSize=2"],
      ] as const) {
        const [tool, rest] = await Promise.all([
          client.callTool({
            name,
            arguments: { limit: 2, mode: "full", locale: "en-us" },
          }),
          page.request.get(`/api/workspace/${path}`),
        ]);
        await expect(rest).toBeOK();
        expect(tool.isError, name).not.toBe(true);
        const body = await rest.json();
        const items = body.data ?? body.schedules;
        expect(items).toHaveLength(2);
        const expected = z
          .array(
            z.object({
              id: z.union([z.string(), z.number()]),
              section: z.object({
                id: z.number(),
                course: z.object({ id: z.number() }),
              }),
            }),
          )
          .parse(items);
        expect(tool.structuredContent, name).toMatchObject({ [key]: expected });
        if (key === "homeworks") {
          const list = z.array(
            z.object({
              commentCount: z.number(),
              completionRequired: z.boolean(),
              description: z.object({ content: z.string() }).nullable(),
            }),
          );
          expect(tool.structuredContent).toMatchObject({
            homeworks: list.parse(items),
          });
          const { homeworks } = z
            .object({ homeworks: z.array(z.looseObject({})) })
            .parse(tool.structuredContent);
          for (const item of homeworks) {
            for (const field of ["createdBy", "updatedBy", "deletedBy"])
              expect(item).not.toHaveProperty(field);
          }
        }
      }
    });
    await test.step("read only the requested subscription term and follow its pagination", async () => {
      const args = { semesterId: 2, limit: 1 };
      const first = await client.callTool({
        name: "workspace_subscription_list",
        arguments: args,
      });
      const second = await client.callTool({
        name: "workspace_subscription_list",
        arguments: { ...args, page: 2, mode: "full" },
      });
      expect(first.isError).not.toBe(true);
      expect(second.isError).not.toBe(true);
      const exhausted = await client.callTool({
        name: "workspace_subscription_list",
        arguments: { ...args, page: 3, mode: "full" },
      });
      expect(exhausted.structuredContent).toMatchObject({
        sections: [],
        pagination: { page: 3, pageSize: 1, total: 2, totalPages: 2 },
      });
      expect(first.structuredContent).toMatchObject({
        pagination: { page: 1, pageSize: 1, total: 2, totalPages: 2 },
        sections: [{ semester: { id: 2 }, kind: expect.any(String) }],
        hint: expect.stringContaining("page=2"),
      });
      expect(second.structuredContent).toMatchObject({
        pagination: { page: 2, pageSize: 1, total: 2, totalPages: 2 },
        sections: [{ semester: { id: 2 }, kind: expect.any(String) }],
      });
      const pageSections = z.object({
        sections: z.array(z.object({ jwId: z.number() })).length(1),
      });
      expect(pageSections.parse(first.structuredContent).sections).not.toEqual(
        pageSections.parse(second.structuredContent).sections,
      );
      for (const mode of ["default", "full"] as const) {
        const summary = await client.callTool({
          name: "workspace_calendar_feed_get",
          arguments: { mode },
        });
        expect(summary.isError).not.toBe(true);
        expect(summary.structuredContent).toMatchObject({
          subscription: {
            sectionCount: 6,
            currentSemesterSections: expect.any(Array),
          },
          hint: expect.stringContaining("workspace_subscription_list"),
        });
        expect(summary.structuredContent).not.toHaveProperty(
          "subscription.sections",
        );
      }
    });
    await test.step("reschedule an assignment and discuss it through MCP", async () => {
      const sectionJwId = 9902001;
      const title = `第三次习题课作业 ${crypto.randomUUID()}`;
      const description = "题目：完成第 3 章习题。提交方式：上传 PDF。";
      const originalDue = "2031-11-18T21:00:00+08:00";
      const extendedDue = "2031-11-20T21:00:00+08:00";
      const published = await client.callTool({
        name: "community_section_homework_create",
        arguments: {
          sectionJwId,
          title,
          description,
          submissionDueAt: originalDue,
        },
      });
      expect(published.isError).not.toBe(true);
      const {
        homework: { id: homeworkId },
      } = z
        .object({ homework: z.object({ id: z.string() }) })
        .parse(published.structuredContent);

      try {
        await test.step("extend the deadline by two days and restore it", async () => {
          const assignments = await client.callTool({
            name: "community_section_homework_list",
            arguments: { sectionJwId },
          });
          const { homeworks } = z
            .object({
              homeworks: z.array(
                z.object({
                  id: z.string(),
                  title: z.string(),
                  submissionDueAtMs: z.number().int().nullable(),
                }),
              ),
            })
            .parse(assignments.structuredContent);
          const assignment = homeworks.find((item) => item.title === title);
          expect(assignment).toEqual({
            id: homeworkId,
            title,
            submissionDueAtMs: Date.parse(originalDue),
          });
          if (!assignment) throw new Error("Assignment was not listed");
          const inverted = await client.callTool({
            name: "community_section_homework_update",
            arguments: { homeworkId, submissionStartAt: extendedDue },
          });
          expect(inverted.structuredContent).toMatchObject({
            success: false,
            error: "date",
            message: "Submission start must be before due",
          });
          try {
            const changed = await client.callTool({
              name: "community_section_homework_update",
              arguments: {
                homeworkId: assignment.id,
                submissionDueAt: extendedDue,
              },
            });
            expect(changed.isError).not.toBe(true);
            expect(changed.structuredContent).toMatchObject({
              homework: {
                id: homeworkId,
                title,
                submissionDueAtMs: Date.parse(extendedDue),
              },
            });
            const readback = await client.callTool({
              name: "community_section_homework_list",
              arguments: { sectionJwId },
            });
            expect(readback.structuredContent).toMatchObject({
              homeworks: expect.arrayContaining([
                expect.objectContaining({
                  id: homeworkId,
                  submissionDueAtMs: Date.parse(extendedDue),
                }),
              ]),
            });
            const detail = await request.get(
              `/api/community/section-homeworks/${homeworkId}`,
            );
            await expect(detail).toBeOK();
            expect(await detail.json()).toMatchObject({
              homework: { title, description: { content: description } },
            });
          } finally {
            const restored = await client.callTool({
              name: "community_section_homework_update",
              arguments: { homeworkId, submissionDueAt: originalDue },
            });
            expect(restored.structuredContent).toMatchObject({
              homework: {
                id: homeworkId,
                submissionDueAtMs: Date.parse(originalDue),
              },
            });
            const readback = await client.callTool({
              name: "community_section_homework_list",
              arguments: { sectionJwId },
            });
            expect(readback.structuredContent).toMatchObject({
              homeworks: expect.arrayContaining([
                expect.objectContaining({
                  id: homeworkId,
                  title,
                  submissionDueAtMs: Date.parse(originalDue),
                }),
              ]),
            });
          }
        });

        await test.step("post, correct, and withdraw a comment on the assignment", async () => {
          const target = { targetType: "homework", homeworkId };
          const body = "请问可以把手写解答扫描成 PDF 提交吗？";
          const correctedBody = "请问可以把手写解答合并成一个 PDF 提交吗？";
          const posted = await client.callTool({
            name: "community_comment_create",
            arguments: { ...target, body },
          });
          expect(posted.isError).not.toBe(true);
          const { id: commentId } = z
            .object({ id: z.string() })
            .parse(posted.structuredContent);
          try {
            const thread = await client.callTool({
              name: "community_comment_list",
              arguments: { ...target, limit: 1 },
            });
            expect(thread.structuredContent).toMatchObject({
              data: [{ id: commentId, body }],
            });
            const discussion = await client.callTool({
              name: "graphql_operation_run",
              arguments: {
                document:
                  "query ReadComment($id: ID!) { community { comment(id: $id) { focusId thread { id body canModerate } } } }",
                variables: { id: commentId },
              },
            });
            expect(discussion.structuredContent).toMatchObject({
              data: {
                community: {
                  comment: {
                    focusId: commentId,
                    thread: [{ id: commentId, body, canModerate: false }],
                  },
                },
              },
            });
            const restricted = await client.callTool({
              name: "graphql_operation_run",
              arguments: {
                document:
                  "query ReadDescription($id: ID!) { community { description(target: {targetType: HOMEWORK, homeworkId: $id}) { description { content } } } }",
                variables: { id: homeworkId },
              },
            });
            expect(restricted.structuredContent).toMatchObject({
              success: false,
              errors: [
                {
                  extensions: {
                    code: "FORBIDDEN",
                    requiredScopes: ["community.description:read"],
                  },
                },
              ],
            });
            const edited = await client.callTool({
              name: "community_comment_update",
              arguments: { commentId, body: correctedBody },
            });
            expect(edited.structuredContent).toMatchObject({
              comment: { id: commentId, body: correctedBody },
            });
            const readback = await client.callTool({
              name: "community_comment_list",
              arguments: { ...target, limit: 1 },
            });
            expect(readback.structuredContent).toMatchObject({
              data: [{ id: commentId, body: correctedBody }],
            });
          } finally {
            const removed = await client.callTool({
              name: "community_comment_delete",
              arguments: { commentId },
            });
            expect(removed.structuredContent).toMatchObject({ success: true });
            const thread = await client.callTool({
              name: "community_comment_list",
              arguments: { ...target, limit: 1 },
            });
            expect(thread.structuredContent).toMatchObject({
              success: true,
              data: [],
              pagination: { total: 0 },
            });
          }
        });
      } finally {
        const removed = await client.callTool({
          name: "community_section_homework_delete",
          arguments: { homeworkId },
        });
        expect(removed.structuredContent).toMatchObject({
          success: true,
          deletedId: homeworkId,
        });
        const readback = await client.callTool({
          name: "community_section_homework_list",
          arguments: { sectionJwId },
        });
        const { homeworks } = z
          .object({
            success: z.literal(true),
            homeworks: z.array(z.object({ id: z.string() })),
          })
          .parse(readback.structuredContent);
        expect(homeworks).not.toContainEqual(
          expect.objectContaining({ id: homeworkId }),
        );
      }
    });
    await test.step("read both registered Young activity detail versions", async () => {
      const youngId = "dev-scenario-young-event";
      const detail = await request.get(`/api/catalog/young-events/${youngId}`);
      await expect(detail).toBeOK();
      const activity = await detail.json();
      const legacy = await client.callTool({
        name: "graphql_operation_run",
        arguments: {
          operationId: "catalog.young_event.get.v1",
          variables: { youngId },
        },
      });
      expect(legacy.isError).not.toBe(true);
      expect(legacy.structuredContent).toHaveProperty(
        "data.catalog.youngEvent.rawJson",
        JSON.stringify(activity.rawJson),
      );
      const structured = await client.callTool({
        name: "graphql_operation_run",
        arguments: {
          operationId: "catalog.young_event.get.v2",
          variables: { youngId },
        },
      });
      expect(structured.isError).not.toBe(true);
      expect(structured.structuredContent).toHaveProperty(
        "data.catalog.youngEvent",
        expect.objectContaining({
          youngId,
          location: activity.location,
          description: activity.description,
          participationNotes: activity.participationNotes,
          signupStatusCode: activity.signupStatusCode,
          requiresSignup: activity.requiresSignup,
        }),
      );
      expect(structured.structuredContent).not.toHaveProperty(
        "data.catalog.youngEvent.rawJson",
      );
    });
  } finally {
    await client.close();
  }
  await test.step("keep MCP upload-write tokens scoped to MCP", async () => {
    const claims = decodeJwt(token);
    expect([claims.aud].flat()).toContain(resource);
    const grantedScopes = Array.isArray(claims.scope)
      ? claims.scope
      : String(claims.scope).split(/\s+/);
    expect(grantedScopes).toContain("workspace.upload:write");
    expect(grantedScopes).not.toContain("profile");

    const filename = `mcp-audience-${crypto.randomUUID()}.txt`;
    const contents = "Owned upload";
    const contentType = "text/plain";
    const session = await page.request.post("/api/workspace/uploads", {
      data: { filename, contentType, size: Buffer.byteLength(contents) },
    });
    await expect(session).toBeOK();
    const { key, url } = await session.json();
    const denied = await request.put(url, {
      data: contents,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": contentType,
      },
    });
    expect(denied.status()).toBe(401);

    const uploadData = { key, filename, contentType };
    const premature = await page.request.post(
      "/api/workspace/uploads/complete",
      {
        data: uploadData,
      },
    );
    expect(premature.status()).toBe(400);
    expect(await premature.json()).toMatchObject({
      error: "Upload session expired",
    });
    await expect(
      await page.request.put(url, {
        data: contents,
        headers: { "content-type": contentType },
      }),
    ).toBeOK();
    const completion = await page.request.post(
      "/api/workspace/uploads/complete",
      {
        data: uploadData,
      },
    );
    await expect(completion).toBeOK();
    const { upload } = await completion.json();
    await expect(
      await page.request.delete(`/api/workspace/uploads/${upload.id}`),
    ).toBeOK();
  });
  // GraphQL sees the same committed record through the independent adapter.
  const graphql = await page.request.post("/api/graphql", {
    data: {
      query: "{ workspace { todos { items { id title } } } }",
    },
  });
  await expect(graphql).toBeOK();
  const graph = await graphql.json();
  expect(graph.errors).toBeUndefined();
  expect(JSON.stringify(graph.data)).toContain(todo.id);
  await test.step("render confirmation buttons disabled before hydration", async () => {
    const context = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    });
    try {
      const serverRendered = await context.newPage();
      await serverRendered.goto("/account/settings/authorizations");
      await expect(
        serverRendered
          .getByRole("listitem")
          .filter({ hasText: clientName })
          .getByRole("button", { name: /revoke/i }),
      ).toBeDisabled();

      await serverRendered.goto("/account/settings/security");
      await expect(
        serverRendered.getByRole("button", {
          name: /rotate.*(calendar|link)/i,
        }),
      ).toBeDisabled();
    } finally {
      await context.close();
    }
  });
  await page.goto("/account/settings/authorizations");
  await page
    .getByRole("listitem")
    .filter({ hasText: clientName })
    .getByRole("button", { name: /revoke/i })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /revoke/i })
    .click();
  await expect(
    page.getByRole("listitem").filter({ hasText: clientName }),
  ).toHaveCount(0);
  const bearer = await playwright.request.newContext({
    extraHTTPHeaders: { authorization: `Bearer ${token}` },
  });
  try {
    expect(
      (
        await bearer.post(resource, {
          data: {
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-03-26",
              capabilities: {},
              clientInfo: { name: "revoked", version: "1" },
            },
          },
        })
      ).status(),
    ).toBe(401);
  } finally {
    await bearer.dispose();
  }
  await expect(
    await page.request.delete(`/api/workspace/todos/${todo.id}`),
  ).toBeOK();
});

test("review and narrow the default OAuth scopes", async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();

  const clientName = `Default scopes ${crypto.randomUUID()}`;
  const redirectUri = `${baseURL}/`;
  const resource = `${baseURL}/api/mcp`;
  const registration = await page.request.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: clientName,
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
  });
  await expect(registration).toBeOK();
  const { client_id: clientId, scope } = z
    .object({ client_id: z.string(), scope: z.string() })
    .parse(await registration.json());
  const requested = scope.split(" ");
  expect(requested).toContain("catalog.bus:read");
  expect(requested).not.toContain("catalog.bus:write");
  expect(requested).toContain("workspace.bus-preferences:write");
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  const authorization = await page.request.get("/api/auth/oauth2/authorize", {
    params: {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      scope,
      resource,
      prompt: "consent",
    },
    maxRedirects: 0,
  });
  expect(authorization.status()).toBe(302);
  await page.goto(authorization.headers().location);
  await expect(
    page.getByRole("heading", { name: `Authorize ${clientName}` }),
  ).toBeVisible();
  const permissions = page.getByRole("region", {
    name: "Requested permissions",
  });
  await expect(
    permissions.getByRole("checkbox", { checked: true }),
  ).toHaveCount(requested.length + 1);
  const identity = permissions.getByRole("checkbox", {
    name: "All identity permissions",
  });
  const identityLabels = {
    openid: "Verify your identity",
    profile: "View your profile information",
    email: /View your email address.*Sensitive/,
    offline_access:
      /Stay signed in and refresh access automatically.*Sensitive/,
  };
  await expect(identity).toBeChecked();
  await expect(
    permissions.getByRole("checkbox", { name: identityLabels.email }),
  ).toBeInViewport();
  await expect(
    permissions.getByRole("checkbox", {
      name: /Read your private calendar feed URL.*Sensitive/,
    }),
  ).toBeInViewport();
  await expect(
    permissions.getByRole("checkbox", {
      name: "Read your Second Classroom notifications",
    }),
  ).toBeChecked();
  const allow = page.getByRole("button", { name: "Allow", exact: true });
  await expect(allow).toBeInViewport();
  const offlineAccess = permissions.getByRole("checkbox", {
    name: identityLabels.offline_access,
  });
  await expect
    .poll(() =>
      offlineAccess.evaluate((checkbox) => {
        const text = checkbox.closest("label")?.querySelector(":scope > span");
        if (!text) throw new Error("The offline-access checkbox needs a label");
        const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
        const firstLineCenter =
          text.getBoundingClientRect().top + lineHeight / 2;
        const bounds = checkbox.getBoundingClientRect();
        return Math.abs(bounds.top + bounds.height / 2 - firstLineCenter);
      }),
    )
    .toBeLessThanOrEqual(1);
  const { backgroundColor, color } = await allow.evaluate((button) => {
    const style = getComputedStyle(button);
    return { backgroundColor: style.backgroundColor, color: style.color };
  });
  await expect(offlineAccess).toHaveCSS("background-color", backgroundColor);
  await expect(offlineAccess).toHaveCSS("border-top-color", backgroundColor);
  await expect(offlineAccess).toHaveCSS("color", color);
  await expect(
    page.getByRole("button", { name: "Deny", exact: true }),
  ).toBeInViewport();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const bodyBottom =
          document.body.getBoundingClientRect().bottom + window.scrollY;
        const visiblePageHeight = Math.max(
          window.innerHeight,
          Math.ceil(bodyBottom),
        );
        return document.documentElement.scrollHeight - visiblePageHeight;
      }),
    )
    .toBeLessThanOrEqual(0);

  await identity.press("Space");
  await expect(identity).toHaveAttribute("aria-checked", "false");
  for (const name of Object.values(identityLabels)) {
    await expect(permissions.getByRole("checkbox", { name })).not.toBeChecked();
  }
  await permissions
    .getByRole("checkbox", { name: identityLabels.profile })
    .press("Space");
  await expect(identity).toHaveAttribute("aria-checked", "mixed");
  await expect(identity).toHaveCSS("background-color", backgroundColor);
  await expect(identity).toHaveCSS("border-top-color", backgroundColor);
  await expect(identity).toHaveCSS("color", color);
  await identity.press("Space");
  await expect(
    permissions.getByRole("checkbox", { checked: true }),
  ).toHaveCount(requested.length + 1);
  await identity.press("Space");
  await expect(identity).toHaveAttribute("aria-checked", "false");

  const manageTodos = permissions.getByRole("checkbox", {
    name: "Manage your todos",
  });
  await manageTodos.focus();
  await expect(manageTodos).toBeInViewport();
  await manageTodos.press("Space");
  await expect(manageTodos).not.toBeChecked();
  await expect(
    permissions.getByRole("checkbox", { name: "Read your todos" }),
  ).toBeChecked();
  const excluded = new Set([
    ...Object.keys(identityLabels),
    "workspace.todo:write",
  ]);
  await expect(
    permissions.getByText(
      `${requested.length - excluded.size} of ${requested.length} selected`,
    ),
  ).toBeVisible();
  await expect(allow).toBeInViewport();
  await allow.click();
  await page.waitForURL(
    (url) => url.pathname === "/" && url.searchParams.has("code"),
  );
  const token = await page.request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      code: new URL(page.url()).searchParams.get("code") ?? "",
      resource,
    },
  });
  await expect(token).toBeOK();
  const grant = z.object({ scope: z.string() }).parse(await token.json());
  expect(new Set(grant.scope.split(" "))).toEqual(
    new Set(requested.filter((item) => !excluded.has(item))),
  );
});
