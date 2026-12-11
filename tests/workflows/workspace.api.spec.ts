import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
});

test("catalog discovery, section subscription, kind change and removal", async ({
  request,
}) => {
  async function readSchedules(params?: Record<string, string>) {
    const response = await request.get("/api/workspace/schedules", { params });
    await expect(response).toBeOK();
    const data: { schedules: { sectionId: number }[] } = await response.json();
    return data.schedules;
  }

  const schedules = await readSchedules();
  expect(schedules.length).toBeGreaterThan(0);
  const day = "2026-05-01";
  const atMidnight = "2026-05-01T00:00:00+08:00";
  const dayRows = await readSchedules({ dateFrom: day, dateTo: day });
  expect(dayRows.length).toBeGreaterThan(0);
  expect(
    await readSchedules({ dateFrom: atMidnight, dateTo: atMidnight }),
  ).toEqual(dayRows);
  const { data: sections } = await (
    await request.get("/api/catalog/sections?pageSize=100")
  ).json();
  const section = sections.find(
    ({ id }: { id: number }) => id === schedules[0].sectionId,
  );
  expect(section).toBeDefined();
  const otherSchedules = schedules.filter(
    ({ sectionId }) => sectionId !== section.id,
  );
  const detail = await request.get(`/api/catalog/sections/${section.jwId}`);
  await expect(detail).toBeOK();
  const course = await request.get(
    `/api/catalog/courses/${section.course.jwId}`,
  );
  await expect(course).toBeOK();
  const historyPath = `/catalog/courses/${section.course.jwId}/sections`;
  const history = await request.get(historyPath);
  await expect(history).toBeOK();
  const sectionLink = `href="/catalog/sections/${section.jwId}"`;
  expect(await history.text()).toContain(sectionLink);
  // With 20 rows per page, this is the largest safe Section history offset.
  const lastAddressablePage = await request.get(
    `${historyPath}?sectionsPage=450359962737050`,
  );
  await expect(lastAddressablePage).toBeOK();
  expect(await lastAddressablePage.text()).not.toContain(sectionLink);
  const teacherId = section.teachers[0]?.id;
  expect(teacherId).toBeGreaterThan(0);
  const teachingHistory = await request.get(
    `/catalog/teachers/${teacherId}/sections`,
  );
  await expect(teachingHistory).toBeOK();
  expect(await teachingHistory.text()).toContain(sectionLink);
  const teachingSection = await request.get(
    `/catalog/sections/${section.jwId}`,
  );
  await expect(teachingSection).toBeOK();
  expect(await teachingSection.text()).toContain(section.code);
  const before = await (
    await request.get("/api/workspace/subscriptions/current")
  ).json();
  const original = before.subscription.sections.find(
    (s: { id: number }) => s.id === section.id,
  );
  await expect(
    await request.delete("/api/workspace/subscriptions", {
      data: { sectionIds: [section.id] },
    }),
  ).toBeOK();
  expect(
    (await (await request.get("/api/workspace/subscriptions/current")).json())
      .subscription.sections,
  ).not.toContainEqual(expect.objectContaining({ id: section.id }));
  expect(await readSchedules()).toEqual(otherSchedules);
  await expect(
    await request.patch("/api/workspace/subscriptions", {
      data: { sectionIds: [section.id] },
    }),
  ).toBeOK();
  await expect(
    await request.patch(`/api/workspace/subscriptions/${section.jwId}`, {
      data: { kind: "auditor" },
    }),
  ).toBeOK();
  expect(
    (await (await request.get("/api/workspace/subscriptions/current")).json())
      .subscription.sections,
  ).toContainEqual(
    expect.objectContaining({ id: section.id, kind: "auditor" }),
  );
  expect(await readSchedules()).toEqual(schedules);
  await expect(
    await request.delete("/api/workspace/subscriptions", {
      data: { sectionIds: [section.id] },
    }),
  ).toBeOK();
  expect(
    (await (await request.get("/api/workspace/subscriptions/current")).json())
      .subscription.sections,
  ).not.toContainEqual(expect.objectContaining({ id: section.id }));
  if (original) {
    await expect(
      await request.patch("/api/workspace/subscriptions", {
        data: { sectionIds: [section.id] },
      }),
    ).toBeOK();
    await expect(
      await request.patch(`/api/workspace/subscriptions/${section.jwId}`, {
        data: { kind: original.kind },
      }),
    ).toBeOK();
  }
});

test("publish homework, discuss it, mark it completed, edit and remove it", async ({
  baseURL,
  playwright,
  request,
}) => {
  const sectionResponse = await request.get("/api/catalog/sections/9902001");
  await expect(sectionResponse).toBeOK();
  const section = await sectionResponse.json();
  const title = `Homework workflow ${crypto.randomUUID()}`;
  const initialDescription = "Initial assignment\nBring a calculator";
  const created = await request.post("/api/community/section-homeworks", {
    data: {
      sectionId: section.id,
      title,
      description: initialDescription,
    },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();
  const path = `/api/community/section-homeworks/${id}`;
  expect(await (await request.get(path)).json()).toMatchObject({
    homework: { id, title },
  });
  const descriptionPath = `/api/community/descriptions?targetType=homework&homeworkId=${id}`;
  const initial = await request.get(descriptionPath);
  await expect(initial).toBeOK();
  expect(await initial.json()).toMatchObject({
    description: {
      content: initialDescription,
      renderedHtml: "<p>Initial assignment<br>\nBring a calculator</p>",
    },
    history: [{ previousContent: null, nextContent: initialDescription }],
  });
  const comment = await request.post("/api/community/comments", {
    data: {
      targetType: "homework",
      homeworkId: id,
      body: `Question about ${title}`,
    },
  });
  await expect(comment).toBeOK();
  const { id: commentId } = await comment.json();
  const thread = `/api/community/comments?targetType=homework&homeworkId=${id}`;
  const threadResponse = await request.get(thread);
  await expect(threadResponse).toBeOK();
  const { data: comments } = await threadResponse.json();
  expect(comments).toContainEqual(expect.objectContaining({ id: commentId }));
  await test.step("reject duplicate comment deletion targets before writing", async () => {
    const endpoint = "/api/community/comments/batch";
    for (const duplicate of [commentId, ` ${commentId} `]) {
      const rejected = await request.delete(endpoint, {
        data: { ids: [commentId, duplicate] },
      });
      expect(rejected.status()).toBe(400);
      expect(await rejected.json()).toEqual({ error: "Invalid batch payload" });
      const current = await request.get(thread);
      await expect(current).toBeOK();
      expect((await current.json()).data).toEqual(comments);
    }
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const distinct = await request.delete(endpoint, { data: { ids } });
    await expect(distinct).toBeOK();
    expect(await distinct.json()).toMatchObject({
      results: ids.map((id) => ({ id, success: false })),
    });
  });
  await expect(
    await request.patch(`/api/community/comments/${commentId}`, {
      data: { body: "Question resolved" },
    }),
  ).toBeOK();
  expect((await (await request.get(thread)).json()).data).toContainEqual(
    expect.objectContaining({ id: commentId, body: "Question resolved" }),
  );
  await test.step("reject duplicate homework completion targets before writing", async () => {
    const endpoint = "/api/workspace/homeworks/completions";
    const before = await request.get(path);
    await expect(before).toBeOK();
    const { homework } = await before.json();
    for (const duplicate of [id, ` ${id} `]) {
      const rejected = await request.put(endpoint, {
        data: {
          items: [
            { homeworkId: id, completed: true },
            { homeworkId: duplicate, completed: false },
          ],
        },
      });
      expect(rejected.status()).toBe(400);
      expect(await rejected.json()).toEqual({
        error: "Invalid completion batch payload",
      });
      const current = await request.get(path);
      await expect(current).toBeOK();
      expect((await current.json()).homework.completion).toEqual(
        homework.completion,
      );
    }
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const distinct = await request.put(endpoint, {
      data: {
        items: ids.map((homeworkId) => ({ homeworkId, completed: true })),
      },
    });
    await expect(distinct).toBeOK();
    expect(await distinct.json()).toMatchObject({
      results: ids.map((homeworkId) => ({ homeworkId, success: false })),
    });
  });
  await expect(
    await request.put(`/api/workspace/homeworks/${id}/completion`, {
      data: { completed: true },
    }),
  ).toBeOK();
  const completed = await (await request.get(path)).json();
  expect(completed.homework.completion).toBeTruthy();
  await expect(
    await request.patch(path, {
      data: { title: `${title} edited`, description: "Updated assignment" },
    }),
  ).toBeOK();
  expect(await (await request.get(path)).json()).toMatchObject({
    homework: {
      id,
      title: `${title} edited`,
      description: { content: "Updated assignment" },
    },
  });
  const edited = await request.get(descriptionPath);
  await expect(edited).toBeOK();
  const { description, history } = await edited.json();
  expect(history).toMatchObject([
    { previousContent: initialDescription, nextContent: "Updated assignment" },
    { previousContent: null, nextContent: initialDescription },
  ]);

  const admin = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await expect(
      await admin.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await expect(
      await admin.patch(`/api/admin/descriptions/${description.id}`, {
        data: { content: "Moderated assignment" },
      }),
    ).toBeOK();
    const otherPage = await admin.get("/api/workspace/homeworks");
    await expect(otherPage).toBeOK();
    expect((await otherPage.json()).data).not.toContainEqual(
      expect.objectContaining({ id }),
    );
  } finally {
    await admin.dispose();
  }

  const moderated = await request.get(descriptionPath);
  await expect(moderated).toBeOK();
  expect(await moderated.json()).toMatchObject({
    description: {
      id: description.id,
      content: "Moderated assignment",
      lastEditedBy: { username: "dev-admin" },
    },
    history: [
      {
        previousContent: "Updated assignment",
        nextContent: "Moderated assignment",
      },
      {
        previousContent: initialDescription,
        nextContent: "Updated assignment",
      },
      { previousContent: null, nextContent: initialDescription },
    ],
  });
  const workspacePage = await request.get(
    "/api/workspace/homeworks?pageSize=50",
    {
      headers: { "accept-language": "en-US" },
    },
  );
  await expect(workspacePage).toBeOK();
  expect(workspacePage.headers()["cache-control"]).toMatch(/private, no-store/);
  expect((await workspacePage.json()).data).toContainEqual(
    expect.objectContaining({
      id,
      title: `${title} edited`,
      completion: completed.homework.completion,
      commentCount: 1,
      createdBy: expect.objectContaining({ username: "dev-user" }),
      section: expect.objectContaining({
        id: section.id,
        course: expect.objectContaining({
          namePrimary: section.course.nameEn || section.course.nameCn,
        }),
      }),
      description: expect.objectContaining({ content: "Moderated assignment" }),
    }),
  );
  await expect(
    await request.delete(`/api/community/comments/${commentId}`),
  ).toBeOK();
  expect((await (await request.get(thread)).json()).data).not.toContainEqual(
    expect.objectContaining({ id: commentId }),
  );
  await expect(await request.delete(path)).toBeOK();
  expect((await request.get(path)).status()).toBe(404);
});

test("upload bytes to local R2, complete, download, rename and delete", async ({
  request,
  playwright,
  baseURL,
}) => {
  const filename = `workflow-${crypto.randomUUID()}.txt`;
  const contents = `File contents ${crypto.randomUUID()}`;
  const session = await request.post("/api/workspace/uploads", {
    data: {
      filename,
      contentType: "text/plain",
      size: Buffer.byteLength(contents),
    },
  });
  await expect(session).toBeOK();
  const { key, url } = await session.json();
  await expect(
    await request.put(url, {
      data: contents,
      headers: { "content-type": "text/plain" },
    }),
  ).toBeOK();
  const completion = await request.post("/api/workspace/uploads/complete", {
    data: { key, filename, contentType: "text/plain" },
  });
  await expect(completion).toBeOK();
  const { upload } = await completion.json();
  const path = `/api/workspace/uploads/${upload.id}`;
  const downloadPath = `${path}/download`;
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await test.step("reject anonymous access to a private upload", async () => {
      expect((await other.get(downloadPath)).status()).toBe(401);
      expect(
        (
          await other.patch(path, { data: { filename: "denied.txt" } })
        ).status(),
      ).toBe(401);
      expect((await other.delete(path)).status()).toBe(401);
    });
    await test.step("reject access from a different signed-in account", async () => {
      await expect(
        await other.post("/api/auth/sign-in/email", {
          data: {
            email: "dev-admin@debug.local",
            password: "dev-admin-password",
          },
        }),
      ).toBeOK();
      const list = await other.get("/api/workspace/uploads");
      await expect(list).toBeOK();
      expect((await list.json()).data).not.toContainEqual(
        expect.objectContaining({ id: upload.id }),
      );
      expect((await other.get(downloadPath)).status()).toBe(404);
      expect(
        (
          await other.patch(path, { data: { filename: "denied.txt" } })
        ).status(),
      ).toBe(404);
      expect((await other.delete(path)).status()).toBe(404);
    });
  } finally {
    await other.dispose();
  }
  const download = await request.get(downloadPath);
  await expect(download).toBeOK();
  expect(download.headers()["content-disposition"]).toContain(filename);
  expect(await download.text()).toBe(contents);
  const renamed = `renamed-${filename}`;
  await expect(
    await request.patch(path, { data: { filename: renamed } }),
  ).toBeOK();
  expect(
    (await (await request.get("/api/workspace/uploads")).json()).data,
  ).toContainEqual(
    expect.objectContaining({ id: upload.id, filename: renamed }),
  );
  const renamedDownload = await request.get(downloadPath);
  await expect(renamedDownload).toBeOK();
  expect(renamedDownload.headers()["content-disposition"]).toContain(renamed);
  expect(await renamedDownload.text()).toBe(contents);
  await expect(await request.delete(path)).toBeOK();
  expect(
    (await (await request.get("/api/workspace/uploads")).json()).data,
  ).not.toContainEqual(expect.objectContaining({ id: upload.id }));
  expect((await request.get(downloadPath)).status()).toBe(404);
});

test("follow an organizer and event, change reminder settings and unfollow", async ({
  baseURL,
  playwright,
  request,
}) => {
  const { data: events } = await (
    await request.get("/api/catalog/young-events?pageSize=1")
  ).json();
  const event = events[0];
  await test.step("read public activity facts across Web, REST, GraphQL and MCP", async () => {
    const missingId = "dev-scenario-young-event-absent";
    const anonymous = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { "accept-language": "en-US", origin: baseURL ?? "" },
    });
    const mcp = new Client({ name: "native-workflow", version: "1.0.0" });
    try {
      const page = await anonymous.get(
        `/catalog/young-events/${event.youngId}`,
      );
      await expect(page).toBeOK();
      const markup = (await page.text()).match(
        /<main\b[^>]*>([\s\S]*?)<\/main>/,
      )?.[1];
      expect(markup).toContain("Organizing unit");
      expect(markup).toContain("Sponsor");
      expect(markup).toContain("Host organizations");
      expect(markup).toContain("Name unconfirmed (fixture-young-organizer-z)");
      const organizationLinks = Array.from(
        (markup ?? "").matchAll(
          /href="\/catalog\/young-events\/organizers\/school%3A(fixture-young-[^"]+)"/g,
        ),
        ([, sourceId]) => sourceId,
      );
      expect(organizationLinks).toEqual([
        "fixture-young-unit",
        "fixture-young-organizer-a",
        "fixture-young-sponsor",
        "fixture-young-organizer-a",
        "fixture-young-organizer-z",
      ]);

      const detail = await anonymous.get(
        `/api/catalog/young-events/${event.youngId}`,
      );
      await expect(detail).toBeOK();
      const structuredPath = `/api/catalog/young-events/by-id/${event.youngId}`;
      expect(detail.headers().deprecation).toBe("@1796745600");
      expect(detail.headers().link).toBe(
        `<${structuredPath}>; rel="successor-version"`,
      );
      const activity = await detail.json();
      const facts = {
        youngId: event.youngId,
        organizerId: event.organizerId,
        organizingUnit: {
          sourceId: "fixture-young-unit",
          name: "Primary Unit",
        },
        sponsors: [
          { sourceId: "fixture-young-organizer-a", name: "Organizer A" },
          { sourceId: "fixture-young-sponsor", name: "Program Sponsor" },
        ],
        organizers: [
          { sourceId: "fixture-young-organizer-a", name: "Organizer A" },
          { sourceId: "fixture-young-organizer-z", name: null },
        ],
      };
      expect(activity).toMatchObject(facts);
      expect(activity.rawJson).toMatchObject({
        id: event.youngId,
        itemStatus: "26",
        itemName: "第二课堂示例活动",
      });
      const structuredDetail = await anonymous.get(structuredPath);
      await expect(structuredDetail).toBeOK();
      expect(structuredDetail.headers().deprecation).toBeUndefined();
      expect(structuredDetail.headers().link).toBeUndefined();
      const { rawJson, ...publicDetail } = activity;
      expect(await structuredDetail.json()).toEqual(publicDetail);

      const graphql = await anonymous.post("/api/graphql", {
        data: {
          query: `
            query ActivityDetails($id: String!, $missing: String!) {
              catalog {
                youngEvent(youngId: $id) {
                  youngId organizerId
                  ...YoungSource
                  organizingUnit { sourceId name }
                  sponsors { sourceId name }
                  organizers { sourceId name }
                }
                structured: youngEvent(youngId: $id) { youngId location requiresSignup }
                missing: youngEvent(youngId: $missing) { youngId }
              }
            }
            fragment YoungSource on YoungEvent { source: rawJson }
          `,
          variables: { id: event.youngId, missing: missingId },
        },
      });
      await expect(graphql).toBeOK();
      const graph = await graphql.json();
      expect(graph.errors).toBeUndefined();
      const {
        youngEvent,
        structured,
        missing: missingEvent,
      } = graph.data.catalog;
      expect(missingEvent).toBeNull();
      expect(youngEvent).toMatchObject(facts);
      expect(JSON.parse(youngEvent.source)).toEqual(rawJson);
      expect(structured).toEqual({
        youngId: event.youngId,
        location: activity.location,
        requiresSignup: activity.requiresSignup,
      });

      const seriesId = "dev-scenario-young-series";
      const seriesPage = await anonymous.get(
        `/catalog/young-events/${seriesId}`,
      );
      await expect(seriesPage).toBeOK();
      const seriesLinks = Array.from(
        (await seriesPage.text()).matchAll(
          /href="\/catalog\/young-events\/dev-scenario-young-series-(a|b|undated)"/g,
        ),
        ([, suffix]) => suffix,
      );
      expect(seriesLinks).toEqual(["a", "b", "undated"]);

      const series = await anonymous.get(
        `/api/catalog/young-events/by-id/${seriesId}`,
      );
      await expect(series).toBeOK();
      expect(await series.json()).toMatchObject({
        seriesParent: null,
        seriesSessions: [
          {
            youngId: `${seriesId}-a`,
            startAt: "2020-01-02T08:00:00+08:00",
            endAt: "2020-01-02T09:00:00+08:00",
            location: "Fixture hall",
          },
          {
            youngId: `${seriesId}-b`,
            startAt: "2020-01-02T08:00:00+08:00",
            endAt: null,
            location: null,
          },
          {
            youngId: `${seriesId}-undated`,
            startAt: null,
            endAt: null,
            location: null,
          },
        ],
      });

      const seriesChildren = await anonymous.post("/api/graphql", {
        data: {
          query: `
            query SeriesChildren($child: String!, $orphan: String!, $other: String!) {
              catalog {
                child: youngEvent(youngId: $child) {
                  seriesParent { youngId name }
                  seriesSessions { youngId }
                }
                orphan: youngEvent(youngId: $orphan) { seriesParent { youngId } }
                other: youngEvent(youngId: $other) { seriesParent { youngId } }
              }
            }
          `,
          variables: {
            child: `${seriesId}-a`,
            orphan: `${seriesId}-orphan`,
            other: `${seriesId}-nonparent`,
          },
        },
      });
      await expect(seriesChildren).toBeOK();
      expect(await seriesChildren.json()).toEqual({
        data: {
          catalog: {
            child: {
              seriesParent: {
                youngId: seriesId,
                name: "Fixture activity series",
              },
              seriesSessions: [],
            },
            orphan: { seriesParent: null },
            other: { seriesParent: null },
          },
        },
      });

      const mcpURL = new URL("/api/mcp", baseURL);
      await mcp.connect(
        new StreamableHTTPClientTransport(mcpURL, {
          requestInit: { headers: { origin: mcpURL.origin } },
        }),
      );
      const full = await mcp.callTool({
        name: "catalog_young_event_get",
        arguments: { youngId: event.youngId, mode: "full" },
      });
      expect(full.structuredContent).toMatchObject({
        found: true,
        event: { ...facts, rawJson: activity.rawJson },
      });
      const compact = await mcp.callTool({
        name: "catalog_young_event_get",
        arguments: { youngId: event.youngId },
      });
      const {
        startAt,
        endAt,
        applyStartAt,
        applyEndAt,
        createdAt,
        lastSeenAt,
        createdAtUpstream,
        updatedAtUpstream,
        auditedAt,
        conflictIntervals,
        seriesSessions,
        ...publicFacts
      } = publicDetail;
      const asMillis = (iso: string | null) =>
        iso === null ? null : Date.parse(iso);
      expect(compact.structuredContent).toMatchObject({
        found: true,
        event: {
          ...publicFacts,
          startAtMs: asMillis(startAt),
          endAtMs: asMillis(endAt),
          applyStartAtMs: asMillis(applyStartAt),
          applyEndAtMs: asMillis(applyEndAt),
          createdAtMs: asMillis(createdAt),
          lastSeenAtMs: asMillis(lastSeenAt),
          createdAtUpstreamMs: asMillis(createdAtUpstream),
          updatedAtUpstreamMs: asMillis(updatedAtUpstream),
          auditedAtMs: asMillis(auditedAt),
          ...(conflictIntervals && {
            conflictIntervals: conflictIntervals.map(
              ({ startAt, endAt }: { startAt: string; endAt: string }) => ({
                startAtMs: Date.parse(startAt),
                endAtMs: Date.parse(endAt),
              }),
            ),
          }),
          ...(seriesSessions && {
            seriesSessions: seriesSessions.map(
              ({
                startAt,
                endAt,
                ...detail
              }: {
                startAt: string | null;
                endAt: string | null;
                youngId: string;
                name: string;
                location: string | null;
              }) => ({
                ...detail,
                startAtMs: asMillis(startAt),
                endAtMs: asMillis(endAt),
              }),
            ),
          }),
        },
      });
      expect(compact.structuredContent).not.toHaveProperty("event.rawJson");
      expect(compact.structuredContent).not.toHaveProperty("event.startAt");
      const unavailable = await mcp.callTool({
        name: "catalog_young_event_get",
        arguments: { youngId: missingId },
      });
      expect(unavailable.structuredContent).toMatchObject({
        found: false,
        event: null,
      });

      const ended = await anonymous.get(
        "/catalog/young-events/dev-scenario-young-event-ended",
      );
      await expect(ended).toBeOK();
      expect(await ended.text()).not.toContain("fixture-young-");
      expect(
        (await anonymous.get(`/catalog/young-events/${missingId}`)).status(),
      ).toBe(404);
      expect(
        (
          await anonymous.get(`/api/catalog/young-events/${missingId}`)
        ).status(),
      ).toBe(404);
      expect(
        (
          await anonymous.get(`/api/catalog/young-events/by-id/${missingId}`)
        ).status(),
      ).toBe(404);

      const organizerPath = "/catalog/young-events/organizers/";
      const activityLink = `href="/catalog/young-events/${event.youngId}"`;
      const schoolId = "school%3Afixture-young-organizer-a";
      for (const organizerId of [
        schoolId,
        "school%3A%2566ixture-young-organizer-a",
        event.organizerId,
      ]) {
        const page = await anonymous.get(organizerPath + organizerId);
        await expect(page).toBeOK();
        expect(await page.text()).toContain(activityLink);
      }
      const unknownDates = await anonymous.get(
        `${organizerPath}${schoolId}?dateUnknown=true`,
      );
      await expect(unknownDates).toBeOK();
      expect(await unknownDates.text()).not.toContain(activityLink);
      const missingOrganizer = await anonymous.get(
        `${organizerPath}school%3Amissing-organizer`,
      );
      expect(missingOrganizer.status()).toBe(404);
    } finally {
      await mcp.close();
      await anonymous.dispose();
    }
  });
  const eventPath = `/api/workspace/young-event-subscriptions/${event.youngId}`;
  const organizerPath = `/api/workspace/young-organizer-subscriptions/${event.organizerId}`;
  const originalEvent = await (await request.get(eventPath)).json();
  const originalOrganizer = await (await request.get(organizerPath)).json();
  await expect(
    await request.put(organizerPath, { data: { subscribed: true } }),
  ).toBeOK();
  expect(await (await request.get(organizerPath)).json()).toMatchObject({
    subscribed: true,
  });
  await expect(
    await request.put(eventPath, {
      data: {
        subscribed: true,
        remindSignup: false,
        remindDeadline: true,
        remindStart: false,
      },
    }),
  ).toBeOK();
  expect(await (await request.get(eventPath)).json()).toMatchObject({
    subscribed: true,
    remindSignup: false,
    remindDeadline: true,
    remindStart: false,
  });
  expect(
    (
      await (
        await request.get("/api/workspace/young-event-subscriptions")
      ).json()
    ).data,
  ).toContainEqual(expect.objectContaining({ youngId: event.youngId }));
  await expect(
    await request.put(eventPath, { data: { subscribed: false } }),
  ).toBeOK();
  await expect(
    await request.put(organizerPath, { data: { subscribed: false } }),
  ).toBeOK();
  expect(await (await request.get(eventPath)).json()).toMatchObject({
    subscribed: false,
  });
  expect(await (await request.get(organizerPath)).json()).toMatchObject({
    subscribed: false,
  });
  await expect(
    await request.put(eventPath, {
      data: {
        subscribed: originalEvent.subscribed,
        remindSignup: originalEvent.remindSignup,
        remindDeadline: originalEvent.remindDeadline,
        remindStart: originalEvent.remindStart,
      },
    }),
  ).toBeOK();
  await expect(
    await request.put(organizerPath, {
      data: { subscribed: originalOrganizer.subscribed },
    }),
  ).toBeOK();
});

test("profile edits survive a new session and sign-out revokes private access", async ({
  request,
}) => {
  const profile = await (await request.get("/api/account/profile")).json();
  const name = `Workflow user ${crypto.randomUUID().slice(0, 8)}`;
  await expect(
    await request.post("/api/auth/update-user", { data: { name } }),
  ).toBeOK();
  await expect(await request.post("/api/auth/sign-out", { data: {} })).toBeOK();
  expect((await request.get("/api/account/profile")).status()).toBe(401);
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  expect(
    await (await request.get("/api/account/profile")).json(),
  ).toMatchObject({ id: profile.id, name });
  await expect(
    await request.post("/api/auth/update-user", {
      data: { name: profile.name },
    }),
  ).toBeOK();
  expect(
    await (await request.get("/api/account/profile")).json(),
  ).toMatchObject({ id: profile.id, name: profile.name });
});
