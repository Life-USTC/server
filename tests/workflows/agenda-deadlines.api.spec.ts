import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
});

test("pending deadlines move between groups at Shanghai midnight", async ({
  request,
}) => {
  const todos = "/api/workspace/todos";
  const ids: string[] = [];
  const title = `Year-end deadline ${crypto.randomUUID()}`;
  try {
    for (const dueAt of [
      "2026-12-30T23:59:59.999+08:00",
      "2026-12-30T16:00:00Z",
      "2026-12-31T23:59:59.999+08:00",
      "2026-12-31T16:00:00Z",
      "2027-01-01T00:00:00.001+08:00",
      "2027-01-03T23:59:59.999+08:00",
      "2027-01-04T00:00:00+08:00",
      null,
    ]) {
      const created = await request.post(todos, { data: { title, dueAt } });
      await expect(created).toBeOK();
      ids.push((await created.json()).id);
    }

    const expected = ids.map((id) => `todo-${id}`);
    const own = (items: { id: string }[]) =>
      items.map(({ id }) => id).filter((id) => expected.includes(id));
    for (const [atTime, today, next] of [
      ["2026-12-31T15:59:59.999Z", expected.slice(1, 3), expected.slice(3, 6)],
      ["2026-12-31T16:00:00Z", expected.slice(3, 5), expected.slice(5, 7)],
    ] as const) {
      const response = await request.get("/api/workspace/overview/actionable", {
        params: { atTime },
      });
      await expect(response).toBeOK();
      const { deadlines, urgency, upcoming } = await response.json();
      expect(own(urgency)).toContain(expected[0]);
      expect(own(upcoming)).not.toContain(expected[0]);
      expect(own(deadlines.today)).toEqual(today);
      expect(own(deadlines.nextThreeDays)).toEqual(next);
      expect(own(deadlines.allPending)).toEqual(expected);
    }
  } finally {
    for (const id of ids) {
      await expect(await request.delete(`${todos}/${id}`)).toBeOK();
    }
  }
});

test("teaching assistants keep future and undated work until it is completed or due", async ({
  request,
}) => {
  const section = await request.get("/api/catalog/sections/9902001");
  await expect(section).toBeOK();
  const { id: sectionId } = await section.json();
  const subscription = "/api/workspace/subscriptions/9902001";
  const homeworks = "/api/community/section-homeworks";
  const atTime = "2026-12-31T12:00:00+08:00";
  const title = `Teaching plan ${crypto.randomUUID()}`;
  const ids: string[] = [];
  try {
    for (const submissionDueAt of [
      atTime,
      "2026-12-31T12:00:00.001+08:00",
      null,
      null,
    ]) {
      const response = await request.post(homeworks, {
        data: {
          sectionId,
          title,
          description: "Read chapter 4",
          submissionDueAt,
        },
      });
      await expect(response).toBeOK();
      ids.push((await response.json()).id);
    }
    await expect(
      await request.put(`/api/workspace/homeworks/${ids[3]}/completion`, {
        data: { completed: true },
      }),
    ).toBeOK();
    await expect(
      await request.patch(subscription, {
        data: { kind: "teaching_assistant" },
      }),
    ).toBeOK();
    const response = await request.get("/api/workspace/overview/actionable", {
      params: { atTime },
    });
    await expect(response).toBeOK();
    const { deadlines } = await response.json();
    const mine = (items: { title: string }[]) =>
      items.filter((item) => item.title === title);
    const remaining = ids.slice(1, 3).map((id) =>
      expect.objectContaining({
        id: `homework-${id}`,
        url: `/catalog/sections/9902001?homeworkId=${id}`,
        content: "Read chapter 4",
        sectionCode: "IS3003.01",
        subscriptionKind: "teaching_assistant",
        completionRequired: false,
      }),
    );
    expect(mine(deadlines.allPending)).toEqual(remaining);
    expect(mine(deadlines.today)).toEqual([remaining[0]]);
    expect(mine(deadlines.nextThreeDays)).toEqual([]);
  } finally {
    await expect(
      await request.patch(subscription, { data: { kind: "regular" } }),
    ).toBeOK();
    for (const id of ids) {
      await expect(await request.delete(`${homeworks}/${id}`)).toBeOK();
    }
  }
});
