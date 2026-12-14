import { expect, test } from "@playwright/test";

test("personal agenda URLs open the matching todo or homework when titles repeat", async ({
  baseURL,
  page,
  playwright,
}) => {
  if (!baseURL) throw new Error("Missing workflow origin");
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
  const jwId = 9902001;
  const section = await page.request.get(`/api/catalog/sections/${jwId}`);
  await expect(section).toBeOK();
  const sectionId = (await section.json()).id;
  const day = "2026-12-15";
  const dueAt = `${day}T12:00:00+08:00`;
  const titleSuffix = crypto.randomUUID();
  const descriptions = ["Check the draft figures", "Submit the signed copy"];
  const todos = "/api/workspace/todos";
  const homeworks = "/api/community/section-homeworks";
  const created: {
    id: string;
    kind: "todo" | "homework";
    endpoint: string;
    href: string;
    title: string;
    description: string;
  }[] = [];

  try {
    for (const description of descriptions) {
      const todoTitle = `Agenda todo ${titleSuffix}`;
      const todo = await page.request.post(todos, {
        data: { title: todoTitle, content: description, dueAt },
      });
      await expect(todo).toBeOK();
      const { id: todoId } = await todo.json();
      created.push({
        id: todoId,
        kind: "todo",
        endpoint: todos,
        href: `/workspace/todos#todo=${todoId}`,
        title: todoTitle,
        description,
      });

      const homeworkTitle = `Agenda homework ${titleSuffix}`;
      const homework = await page.request.post(homeworks, {
        data: {
          sectionId,
          title: homeworkTitle,
          description,
          submissionDueAt: dueAt,
        },
      });
      await expect(homework).toBeOK();
      const { id: homeworkId } = await homework.json();
      created.push({
        id: homeworkId,
        kind: "homework",
        endpoint: homeworks,
        href: `/catalog/sections/${jwId}?homeworkId=${homeworkId}`,
        title: homeworkTitle,
        description,
      });
    }

    const range = new URLSearchParams({
      dateFrom: day,
      dateTo: day,
      pageSize: "100",
    });
    const calendarPath = `/api/workspace/calendar/events?${range}`;
    const calendar = await page.request.get(calendarPath);
    await expect(calendar).toBeOK();
    expect(calendar.headers()["cache-control"]).toContain("no-store");
    const items = (await calendar.json()).data;
    const graphql = await page.request.post("/api/graphql", {
      data: {
        query: `query($day: String!) {
          workspace { calendarEvents(dateFrom: $day, dateTo: $day, page: { pageSize: 100 }) {
            items { id title url }
          } }
        }`,
        variables: { day },
      },
    });
    await expect(graphql).toBeOK();
    const graph = await graphql.json();
    expect(graph.errors).toBeUndefined();
    const anchor = new URLSearchParams({ atTime: `${day}T10:00:00+08:00` });
    const overview = await page.request.get(
      `/api/workspace/overview/actionable?${anchor}`,
    );
    await expect(overview).toBeOK();
    const { deadlines } = await overview.json();

    for (const entry of created) {
      const eventId = `${entry.kind}-${entry.id}`;
      const item = items.find((value: { id: string }) => value.id === eventId);
      expect(item).toMatchObject({
        title: entry.title,
        url: entry.href,
        target: { kind: entry.kind, id: entry.id },
      });
      expect(graph.data.workspace.calendarEvents.items).toContainEqual({
        id: eventId,
        title: entry.title,
        url: entry.href,
      });
      expect(deadlines.allPending).toContainEqual(
        expect.objectContaining({ id: eventId, url: entry.href }),
      );
      const navigation = await page.goto(item.url);
      await expect(page).toHaveURL(entry.href);
      const detail = page.getByRole("dialog", {
        name: entry.title,
        exact: true,
      });
      await expect(
        detail.getByText(entry.description, { exact: true }),
      ).toBeVisible();
      if (entry.kind === "todo") {
        expect(navigation?.request().url()).not.toContain(entry.id);
      }
    }

    const visitor = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { origin: baseURL },
    });
    try {
      expect((await visitor.get(calendarPath)).status()).toBe(401);
      await expect(
        await visitor.post("/api/auth/sign-in/email", {
          data: {
            email: "dev-admin@debug.local",
            password: "dev-admin-password",
          },
        }),
      ).toBeOK();
      const otherCalendar = await visitor.get(calendarPath);
      await expect(otherCalendar).toBeOK();
      const otherItems = (await otherCalendar.json()).data;
      for (const { id, kind } of created) {
        if (kind === "todo") {
          expect(otherItems).not.toContainEqual(
            expect.objectContaining({ id: `todo-${id}` }),
          );
        }
      }
    } finally {
      await visitor.dispose();
    }
  } finally {
    for (const { id, endpoint } of created.reverse()) {
      await expect(await page.request.delete(`${endpoint}/${id}`)).toBeOK();
    }
  }
});
