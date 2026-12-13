import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client as PgClient } from "pg";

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

      const schema = await anonymous.post("/api/graphql", {
        headers: { accept: "application/graphql-response+json" },
        data: {
          query: `{
            __type(name: "YoungEvent") {
              fields(includeDeprecated: true) { name isDeprecated deprecationReason }
            }
          }`,
        },
      });
      const discovery = await schema.json();
      if (process.env.NODE_ENV === "production") {
        expect(schema.status()).toBe(400);
        expect(discovery).not.toHaveProperty("data");
        expect(discovery.errors).toContainEqual(
          expect.objectContaining({
            message: expect.stringContaining('"__type"'),
            extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
          }),
        );
      } else {
        await expect(schema).toBeOK();
        expect(discovery.errors).toBeUndefined();
        expect(discovery.data.__type.fields).toContainEqual({
          name: "rawJson",
          isDeprecated: true,
          deprecationReason: expect.stringContaining(
            "catalog.young_event.get.v2",
          ),
        });
      }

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

  await test.step("expire restricted source records without changing public facts or subscriptions", async () => {
    const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
    const owner = new PgClient({ connectionString });
    const youngId = crypto.randomUUID();
    const publishedMarker = crypto.randomUUID();
    const restrictedMarker = crypto.randomUUID();
    const subscription = `/api/workspace/young-event-subscriptions/${youngId}`;
    const purge =
      "SELECT public.purge_expired_young_event_observations()::int AS deleted";
    const anonymous = await playwright.request.newContext({ baseURL });
    let created = false;
    try {
      await owner.connect();
      const {
        rows: [record],
      } = await owner.query(
        `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "rawJson")
         VALUES ($1, 'Campus concert', true, jsonb_build_object('published', $2::text)) RETURNING id`,
        [youngId, publishedMarker],
      );
      created = true;
      await owner.query(
        `INSERT INTO "YoungEventObservation" ("eventId", source, "sourceEndpoint", "observedAt", payload)
         SELECT $1, source, 'https://young.ustc.edu.cn/' || source,
                now() - age, jsonb_build_object('restricted', $2::text)
         FROM (VALUES ('active', interval '719 hours'), ('ended', interval '721 hours'),
                      ('series', interval '722 hours')) AS observations(source, age)`,
        [record.id, restrictedMarker],
      );
      await expect(
        await request.put(subscription, { data: { subscribed: true } }),
      ).toBeOK();
      const path = "/api/catalog/young-events";
      const legacy = await anonymous.get(`${path}/${youngId}`);
      const structured = await anonymous.get(`${path}/by-id/${youngId}`);
      await expect(legacy).toBeOK();
      await expect(structured).toBeOK();
      const { rawJson: published, ...detail } = await legacy.json();
      expect(published).toEqual({ published: publishedMarker });
      expect(await legacy.text()).not.toContain(restrictedMarker);
      expect(await structured.json()).toEqual(detail);

      const webPath = `/catalog/young-events/${youngId}`;
      for (const [url, contentType] of [
        [webPath, "text/html"],
        [`${webPath}/__data.json`, "application/json"],
      ]) {
        const response = await anonymous.get(url);
        await expect(response).toBeOK();
        expect(response.headers()["content-type"]).toContain(contentType);
        const body = await response.text();
        expect(body).toContain(youngId);
        expect(body).toContain("Campus concert");
        expect(body).not.toContain(publishedMarker);
        expect(body).not.toContain(restrictedMarker);
      }

      for (const [role, url] of [
        ["life_ustc_runtime", process.env.DATABASE_URL],
        ["life_ustc_auth_runtime", process.env.AUTH_DATABASE_URL],
        ["life_ustc_maintenance_runtime", process.env.MAINTENANCE_DATABASE_URL],
      ] as const) {
        if (!url) throw new Error(`Missing database connection for ${role}`);
        const runtime = new PgClient({ connectionString: url });
        await runtime.connect();
        try {
          expect((await runtime.query("SELECT current_user")).rows).toEqual([
            { current_user: role },
          ]);
          await expect(
            runtime.query(
              'SELECT payload FROM "YoungEventObservation" LIMIT 1',
            ),
          ).rejects.toMatchObject({ code: "42501" });
          // Never commit maintenance writes, even if a role unexpectedly has access.
          await runtime.query("BEGIN");
          await runtime.query("SET LOCAL statement_timeout = '3s'");
          if (role !== "life_ustc_maintenance_runtime") {
            await expect(runtime.query(purge)).rejects.toMatchObject({
              code: "42501",
            });
            continue;
          }
          await owner.query("BEGIN");
          const locked = await owner.query(
            `SELECT source FROM "YoungEventObservation"
             WHERE "eventId" = $1 AND source = 'ended' FOR UPDATE`,
            [record.id],
          );
          expect(locked.rowCount).toBe(1);
          expect((await runtime.query(purge)).rows).toEqual([{ deleted: 1 }]);
          expect((await runtime.query(purge)).rows).toEqual([{ deleted: 0 }]);
          await owner.query("ROLLBACK");
          expect((await runtime.query(purge)).rows).toEqual([{ deleted: 1 }]);
          expect((await runtime.query(purge)).rows).toEqual([{ deleted: 0 }]);
          // An ordinary read would still see rows pending deletion. Skip those locks on all three tables.
          const remaining = await owner.query(
            `SELECT o.source, e."rawJson", s."youngId"
             FROM "YoungEventObservation" o
             JOIN "YoungEvent" e ON e.id = o."eventId"
             JOIN "UserYoungEventSubscription" s ON s."youngId" = e."youngId"
             WHERE e.id = $1 FOR UPDATE SKIP LOCKED`,
            [record.id],
          );
          expect(remaining.rows).toEqual([
            { source: "active", rawJson: published, youngId },
          ]);
        } finally {
          try {
            await runtime.query("ROLLBACK");
          } finally {
            await runtime.end();
          }
        }
      }
    } finally {
      try {
        if (created) {
          await owner.query("ROLLBACK");
          await owner.query(
            'DELETE FROM "UserYoungEventSubscription" WHERE "youngId" = $1',
            [youngId],
          );
          await owner.query('DELETE FROM "YoungEvent" WHERE "youngId" = $1', [
            youngId,
          ]);
        }
      } finally {
        await Promise.all([owner.end(), anonymous.dispose()]);
      }
    }
  });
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
