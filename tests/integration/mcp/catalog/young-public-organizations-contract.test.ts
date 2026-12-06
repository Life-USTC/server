import {
  listYoungCalendarEvents,
  listYoungEvents,
} from "@/features/young/server/young-event-service";
import {
  getYoungEventDetailRoute,
  getYoungEventsRoute,
  getYoungOrganizerDetailRoute,
  getYoungOrganizersRoute,
} from "@/lib/api/routes/young-event-routes";
import { createGraphqlYoga } from "@/lib/graphql/server";
import { publicCatalogProtocolTest as test } from "../../../shared/public-catalog-protocol-fixture";

const guitarSeries = {
  youngId: "63ab7ffc32913e3cbfedeaeb2b34c10a",
  name: "吉协高新分社 2026 春周常排练",
};
const guitarChapter = {
  sourceId: "2abed35ac3624b5181ff363f1dcfa55d",
  name: "学生吉他协会高新园区分社",
};
const university = { sourceId: "211134", name: "中国科学技术大学" };
const sessions = [
  {
    youngId: "ae8f22a08186a65fca237f044f4162d4",
    name: "周常排练 3.16-3.22",
    startAt: "2026-03-18T11:00:00+08:00",
    endAt: "2026-03-22T11:00:00+08:00",
    location: "GH304",
  },
  {
    youngId: "fa69539ec3c42a2de99c827b36e0312f",
    name: "周常排练 3.30-4.5",
    startAt: "2026-03-30T14:00:00+08:00",
    endAt: "2026-04-05T00:00:00+08:00",
    location: "GH304",
  },
  {
    youngId: "71a89aa2ed23d50edc35d0ca565d963e",
    name: "周常排练 4.6-4.13",
    startAt: "2026-04-06T12:00:00+08:00",
    endAt: "2026-04-13T12:00:00+08:00",
    location: "gh304",
  },
];
const unknown = { sourceId: "unverified-school-organization", name: null };
const legacyId = "legacy-university";

test("young-event.public-school-organizations-and-series", {
  tags: ["@Young/REST", "@Young/GraphQL", "@Young/MCP"],
}, async ({ isolatedDatabase, protocolRuntime, publicCatalogMcp, expect }) => {
  await protocolRuntime.run(async () => {
    const db = isolatedDatabase.owner;
    await db.youngOrganizer.create({
      data: {
        id: legacyId,
        name: university.name,
        normalizedName: university.name,
      },
    });
    await db.youngOrganization.createMany({
      data: [
        ...[guitarChapter, university].map((organization) => ({
          ...organization,
          nameObservedAt: new Date("2026-12-06T00:00:00Z"),
          nameSourceSha256: "a".repeat(64),
        })),
        unknown,
      ],
    });
    const series = await db.youngEvent.create({
      data: {
        ...guitarSeries,
        categoryCode: "1",
        departmentId: guitarChapter.sourceId,
        department: guitarChapter.name,
        organizerId: legacyId,
        organizer: university.name,
        isActive: false,
        rawJson: {},
      },
    });
    for (const [role, organizationSourceId] of [
      ["organizing_unit", guitarChapter.sourceId],
      ["sponsor", university.sourceId],
      ["organizer", university.sourceId],
      ["organizer", unknown.sourceId],
    ]) {
      await db.youngEventOrganizationMember.create({
        data: { eventId: series.id, role, organizationSourceId },
      });
    }
    for (const session of [...sessions].reverse()) {
      const activity = await db.youngEvent.create({
        data: {
          ...session,
          startAt: new Date(session.startAt),
          endAt: new Date(session.endAt),
          isActive: false,
          rawJson: { pid: guitarSeries.youngId },
        },
      });
      await db.youngEventOrganizationMember.create({
        data: {
          eventId: activity.id,
          role: "organizing_unit",
          organizationSourceId: guitarChapter.sourceId,
        },
      });
    }
    const unrelated = { youngId: "unrelated-activity", name: sessions[0].name };
    await db.youngEvent.create({
      data: { ...unrelated, rawJson: {}, isActive: false },
    });

    const origin = "https://example.test";
    async function rest(route: () => Promise<Response>) {
      const response = await protocolRuntime.request(route);
      expect(response.status).toBe(200);
      return response.json();
    }
    function list(query: Record<string, string>) {
      return rest(() =>
        getYoungEventsRoute(
          new Request(
            `${origin}/api/catalog/young-events?${new URLSearchParams(query)}`,
          ),
        ),
      );
    }
    function detail(id: string) {
      return rest(() =>
        getYoungEventDetailRoute(
          new Request(`${origin}/api/catalog/young-events/${id}`),
          { youngId: id },
        ),
      );
    }
    function organizer(id: string) {
      return rest(() =>
        getYoungOrganizerDetailRoute(
          new Request(`${origin}/api/catalog/young-organizers/${id}`),
          { organizerId: id },
        ),
      );
    }

    expect(await detail(guitarSeries.youngId)).toMatchObject({
      organizingUnit: guitarChapter,
      organizerId: legacyId,
      sponsors: [university],
      organizers: [university, unknown],
      seriesParent: null,
      seriesSessions: sessions,
    });
    for (const session of sessions) {
      expect(await detail(session.youngId)).toMatchObject({
        seriesParent: guitarSeries,
      });
    }
    expect(await detail(unrelated.youngId)).toMatchObject({
      seriesParent: null,
      seriesSessions: [],
    });
    for (const org of [guitarChapter, university, unknown]) {
      const result = await list({
        organizationId: org.sourceId,
        search: guitarSeries.name,
      });
      expect(result.pagination.total).toBe(1);
      expect(result.data[0]).toMatchObject({
        ...guitarSeries,
        organizingUnit: guitarChapter,
      });
      expect(result.data[0]).not.toHaveProperty("seriesSessions");
    }
    const schoolId = `school:${guitarChapter.sourceId}`;
    for (const filter of [
      { organizerId: schoolId },
      { organizationId: guitarChapter.sourceId },
    ]) {
      const input = { ...filter, dateFrom: "2026-03-01", dateTo: "2026-05-01" };
      const list = await protocolRuntime.request(() => listYoungEvents(input));
      const calendar = await protocolRuntime.request(() =>
        listYoungCalendarEvents(input),
      );
      expect(calendar.data.map((event) => event.youngId)).toEqual(
        list.data.map((event) => event.youngId),
      );
      expect(calendar.data.map((event) => event.youngId)).toEqual(
        sessions.map((event) => event.youngId),
      );
      expect(calendar.unknownDateCount).toBe(list.unknownDateCount);
      expect(calendar.unknownDateCount).toBe(1);
    }

    expect((await list({ organizerId: schoolId })).pagination.total).toBe(4);
    expect((await list({ organizerId: legacyId })).pagination.total).toBe(1);
    expect(await organizer(guitarChapter.sourceId)).toMatchObject({
      id: schoolId,
      ...guitarChapter,
      totalCount: 4,
    });
    expect(await organizer(university.sourceId)).toMatchObject({
      ...university,
      totalCount: 1,
    });
    expect(await organizer(unknown.sourceId)).toMatchObject({
      sourceId: unknown.sourceId,
      name: unknown.sourceId,
    });
    const directory = await rest(() =>
      getYoungOrganizersRoute(
        new Request(`${origin}/api/catalog/young-organizers?scope=school`),
      ),
    );
    expect(
      directory.data.map((row: { sourceId: string }) => row.sourceId).sort(),
    ).toEqual(
      [guitarChapter.sourceId, university.sourceId, unknown.sourceId].sort(),
    );

    const graphql = await protocolRuntime.request(() =>
      createGraphqlYoga(false).fetch(
        `${origin}/api/graphql`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            query: `query($id: String!, $sourceId: String!) {
              catalog {
                youngEvent(youngId: $id) {
                  organizingUnit { sourceId name }
                  seriesSessions { youngId }
                }
                youngEvents(filter: {organizationId: $sourceId}) {
                  items { youngId }
                  pageInfo { total }
                }
                youngOrganizer(organizerId: $sourceId) { id sourceId totalCount }
              }
            }`,
            variables: {
              id: guitarSeries.youngId,
              sourceId: university.sourceId,
            },
          }),
        },
        { locals: { locale: "zh-cn" }, principal: { kind: "anonymous" } },
      ),
    );
    const gql = await graphql.json();
    expect(gql.errors).toBeUndefined();
    expect(gql.data.catalog).toEqual({
      youngEvent: {
        organizingUnit: guitarChapter,
        seriesSessions: sessions.map(({ youngId }) => ({ youngId })),
      },
      youngEvents: {
        items: [{ youngId: guitarSeries.youngId }],
        pageInfo: { total: 1 },
      },
      youngOrganizer: {
        id: `school:${university.sourceId}`,
        sourceId: university.sourceId,
        totalCount: 1,
      },
    });

    await publicCatalogMcp.initialize();
    const client = publicCatalogMcp.client;
    const mcpEvent = await client.call("catalog_young_event_get", {
      youngId: guitarSeries.youngId,
    });
    expect(mcpEvent).toMatchObject({
      event: { organizingUnit: guitarChapter, seriesSessions: sessions },
    });
    const mcpOrganizer = await client.call("catalog_young_organizer_get", {
      organizerId: university.sourceId,
    });
    expect(mcpOrganizer).toMatchObject({
      organizer: { ...university, totalCount: 1 },
    });
    const mcpList = await client.call("catalog_young_event_list", {
      organizationId: university.sourceId,
    });
    expect(mcpList).toMatchObject({
      data: [guitarSeries],
      pagination: { total: 1 },
    });
    const mcpDirectory = await client.call("catalog_young_organizer_list", {
      scope: "school",
      search: guitarChapter.name,
    });
    expect(mcpDirectory).toMatchObject({
      data: [guitarChapter],
      pagination: { total: 1 },
    });
  });
});
