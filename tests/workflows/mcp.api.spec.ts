import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client as PostgresClient } from "pg";
import { z } from "zod";

for (const mode of ["legacy", "auto"] as const) {
  test(`discover and use public MCP tools over ${mode} Streamable HTTP`, async ({
    baseURL,
    request,
  }) => {
    const endpoint = new URL("/api/mcp", baseURL);
    const client = new Client(
      { name: "native-workflow", version: "1.0.0" },
      { versionNegotiation: { mode } },
    );
    try {
      await client.connect(
        new StreamableHTTPClientTransport(endpoint, {
          requestInit: { headers: { origin: endpoint.origin } },
        }),
      );
      expect(client.getNegotiatedProtocolVersion()).toBe(
        mode === "auto" ? "2026-07-28" : "2025-11-25",
      );
      await test.step("load the full tool directory within its size budget", async () => {
        const listing = await client.listTools();
        expect(listing.nextCursor).toBeUndefined();
        expect(listing.tools.map((tool) => tool.name)).toContain(
          "workspace_snapshot_get",
        );
        expect(
          listing.tools.find((tool) => tool.name === "catalog_section_search"),
        ).toMatchObject({
          inputSchema: {
            additionalProperties: false,
            properties: { search: { type: "string" } },
          },
          outputSchema: { type: "object" },
          _meta: { securitySchemes: [{ type: "noauth" }] },
        });
        expect(
          listing.tools.find(
            (tool) => tool.name === "catalog_bus_departure_next",
          )?.outputSchema,
        ).toMatchObject({
          type: "object",
          additionalProperties: false,
          properties: {
            atTimeMs: { type: "integer", description: "Unix milliseconds." },
            timeHint: { type: "string" },
          },
        });
        expect(Buffer.byteLength(JSON.stringify(listing))).toBeLessThan(
          750_000,
        );
        expect(client.getInstructions()).toContain("catalog_bus_route_list");
        for (const [name, origin, destination] of [
          ["catalog_bus_route_search", "originCampusId", "destinationCampusId"],
          [
            "catalog_bus_departure_next",
            "originCampusId",
            "destinationCampusId",
          ],
          [
            "workspace_bus_preferences_set",
            "preferredOriginCampusId",
            "preferredDestinationCampusId",
          ],
        ] as const) {
          const stop = {
            description: expect.stringContaining("catalog_bus_route_list"),
          };
          expect(
            listing.tools.find((tool) => tool.name === name)?.inputSchema
              .properties,
          ).toMatchObject({ [origin]: stop, [destination]: stop });
        }
      });
      await test.step("return one usable, compact section and keep full details available", async () => {
        const args = { search: "ASTRON1501", limit: 1, locale: "en-us" };
        const compact = await client.callTool({
          name: "catalog_section_search",
          arguments: args,
        });
        const full = await client.callTool({
          name: "catalog_section_search",
          arguments: { ...args, mode: "full" },
        });
        expect(compact.isError).not.toBe(true);
        expect(full.isError).not.toBe(true);
        const pagination = { page: 1, pageSize: 1, total: 1, totalPages: 1 };
        expect(compact.structuredContent).toMatchObject({
          success: true,
          pagination,
          data: [
            {
              jwId: 9902002,
              code: "ASTRON1501.01",
              course: {
                code: "ASTRON1501",
                nameCn: "天体物理概观",
                nameEn: "Introduction to Astrophysics",
              },
              campus: { nameCn: "东校区", nameEn: "East Campus" },
              teachers: [{ id: 2, nameCn: "王伟", nameEn: "Wang Wei" }],
            },
          ],
        });
        expect(compact.structuredContent).not.toHaveProperty(
          "data.0.course.namePrimary",
        );
        expect(full.structuredContent).toHaveProperty(
          "data.0.course.namePrimary",
          "Introduction to Astrophysics",
        );
        expect(full.structuredContent).toHaveProperty("pagination", pagination);
        expect(compact.content).toEqual([
          {
            type: "text",
            text: expect.any(String),
          },
        ]);
        const content = compact.content[0];
        if (content.type !== "text") throw new Error("Expected MCP JSON text");
        expect(JSON.parse(content.text)).toEqual(compact.structuredContent);
      });
      await test.step("return semester boundaries as Hefei calendar dates", async () => {
        for (const mode of ["default", "full"] as const) {
          const result = await client.callTool({
            name: "catalog_semester_list",
            arguments: { mode, limit: 1 },
          });
          expect(result.isError).not.toBe(true);
          expect(result.structuredContent).toMatchObject({
            timeHint: expect.stringMatching(/合肥.*Asia\/Shanghai.*UTC\+8/),
            data: [
              {
                startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
                endDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
              },
            ],
          });
        }
      });
      await test.step("use the campus day for public schedule ranges across REST and MCP", async () => {
        for (const day of [
          "2026-05-01",
          "2026-05-01T00:00:00+08:00",
          "2026-04-30T19:00:00Z",
        ]) {
          const filters = { sectionJwId: 9902002, dateFrom: day, dateTo: day };
          const rest = await request.get("/api/catalog/schedules", {
            params: filters,
          });
          await expect(rest).toBeOK();
          expect(await rest.json()).toMatchObject({
            data: [{ id: 3 }],
            pagination: { total: 1 },
          });
          const mcp = await client.callTool({
            name: "catalog_schedule_list",
            arguments: filters,
          });
          expect(mcp.isError).not.toBe(true);
          expect(mcp.structuredContent).toMatchObject({
            data: [{ id: 3, date: "2026-05-01", startTime: "14:00" }],
            pagination: { total: 1 },
          });
        }
      });
      await test.step("surface a misspelled search parameter as a tool error", async () => {
        for (const name of [
          "catalog_course_search",
          "catalog_section_search",
          "catalog_teacher_search",
        ]) {
          const result = await client.callTool({
            name,
            arguments: { query: "ASTRON1501", limit: 1 },
          });
          expect(result.isError).toBe(true);
          expect(result.content).toEqual([
            { type: "text", text: expect.stringContaining("query") },
          ]);
        }
      });
      await test.step("identify a course level and tell the caller how to find its sections", async () => {
        const search = await client.callTool({
          name: "catalog_course_search",
          arguments: { search: "ASTRON1501", locale: "en-us", limit: 1 },
        });
        expect(search.isError).not.toBe(true);
        expect(search.structuredContent).toMatchObject({
          data: [
            {
              jwId: 9901002,
              educationLevelLabel: "Undergraduate",
              categoryLabel: "Disciplinary Foundation",
            },
          ],
        });
        const detail = await client.callTool({
          name: "catalog_course_get",
          arguments: { jwId: 9901002 },
        });
        expect(detail.isError).not.toBe(true);
        expect(detail.structuredContent).toMatchObject({
          found: true,
          sectionCount: 1,
          hint: expect.stringContaining("catalog_section_search"),
        });
      });
      await test.step("distinguish a missing record from an empty search", async () => {
        for (const [domain, idKey] of [
          ["course", "jwId"],
          ["section", "jwId"],
          ["teacher", "id"],
        ]) {
          const absent = await client.callTool({
            name: `catalog_${domain}_get`,
            arguments: { [idKey]: 2_147_483_647 },
          });
          expect(absent).toMatchObject({
            isError: true,
            structuredContent: {
              success: false,
              error: "not_found",
              found: false,
              hint: expect.stringContaining(`catalog_${domain}_search`),
            },
          });
          expect(absent.content).toEqual([
            { type: "text", text: JSON.stringify(absent.structuredContent) },
          ]);
        }
        const empty = await client.callTool({
          name: "catalog_section_search",
          arguments: { search: "not-a-seeded-section-1951" },
        });
        expect(empty.isError).not.toBe(true);
        expect(empty.structuredContent).toMatchObject({
          success: true,
          data: [],
          pagination: { total: 0 },
        });
      });
    } finally {
      await client.close();
    }
  });
}

test("recover from a course campus ID without mistaking it for a missing shuttle route", async ({
  baseURL,
  request,
}) => {
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL)),
    );
    const trip = {
      originCampusId: 1,
      destinationCampusId: 33,
      atTime: "2026-12-13",
      locale: "en-us",
    };
    const invalid = await request.get("/api/catalog/bus/next", {
      params: trip,
    });
    await expect(invalid).toBeOK();
    const answer = await invalid.json();
    expect(answer).toMatchObject({
      destinationCampus: null,
      nextDeparture: null,
      message: expect.stringContaining("shuttle stop ID (33)"),
    });
    expect(answer.message).toContain("2 西区");
    const wrong = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: trip,
    });
    expect(wrong.structuredContent).toMatchObject({
      message: answer.message,
      hint: expect.stringContaining("catalog_bus_route_list"),
    });
    const directory = await client.callTool({
      name: "catalog_bus_route_list",
      arguments: {},
    });
    const { campuses: stops } = z
      .object({
        campuses: z.array(z.object({ nameCn: z.string(), id: z.number() })),
      })
      .parse(directory.structuredContent);
    const west = stops.find((stop) => stop.nameCn === "西区");
    expect(west).toBeDefined();
    const corrected = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...trip, destinationCampusId: west?.id, limit: 1 },
    });
    expect(corrected.structuredContent).toMatchObject({
      destinationCampus: { nameCn: "西区" },
      departures: [
        {
          serviceDate: "2026-12-13",
          arrivalAtMs: Date.parse("2026-12-13T07:10:00+08:00"),
        },
      ],
    });
    const historical = await client.callTool({
      name: "catalog_bus_route_search",
      arguments: {
        originCampusId: 33,
        versionKey: "static-bus-structured",
        locale: "zh-cn",
        mode: "full",
      },
    });
    expect(historical.structuredContent).toMatchObject({
      total: 0,
      hint: expect.stringContaining("catalog_bus_timetable_get"),
    });
    const disconnected = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...trip, originCampusId: 4, destinationCampusId: 7 },
    });
    expect(disconnected.structuredContent).toMatchObject({
      originCampus: { id: 4 },
      destinationCampus: { id: 7 },
      departures: [],
      hint: expect.stringContaining("atTime"),
    });
  } finally {
    await client.close();
  }
});

test("plan a shuttle after the last Friday bus with a dated Sunday departure", async ({
  baseURL,
  request,
}) => {
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint));
    const args = {
      originCampusId: 1,
      destinationCampusId: 2,
      atTime: "2026-12-11T23:00:00+08:00",
      limit: 1,
    };
    const nextService = {
      serviceDate: "2026-12-13",
      departureAtMs: Date.parse("2026-12-13T07:00:00+08:00"),
      arrivalAtMs: Date.parse("2026-12-13T07:10:00+08:00"),
      minutesUntilDeparture: 32 * 60,
    };
    for (const mode of ["default", "full"] as const) {
      const result = await client.callTool({
        name: "catalog_bus_departure_next",
        arguments: { ...args, mode },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        atTimeMs: Date.parse(args.atTime),
        departures: [],
        timeZone: "Asia/Shanghai",
        timeHint: expect.stringContaining("UTC+8"),
        hint: expect.stringContaining("atTime"),
        nextAvailableDeparture: {
          ...nextService,
          dayType: "sunday",
        },
      });
      if (mode === "full") {
        expect(result.structuredContent).toHaveProperty("atTime");
        expect(result.structuredContent).toHaveProperty(
          "nextAvailableDeparture.departureTime",
          "07:00",
        );
      } else {
        expect(result.structuredContent).not.toHaveProperty("atTime");
        expect(result.structuredContent).not.toHaveProperty(
          "nextAvailableDeparture.departureTime",
        );
      }
    }
    const dateOnly = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...args, atTime: "2026-12-13" },
    });
    expect(dateOnly.isError).not.toBe(true);
    expect(dateOnly.structuredContent).toMatchObject({
      atTimeMs: Date.parse("2026-12-12T16:00:00.000Z"),
      departures: [
        {
          serviceDate: "2026-12-13",
          departureAtMs: Date.parse("2026-12-13T07:00:00+08:00"),
        },
      ],
    });
    const campusMidnight = Date.parse("2026-12-12T16:00:00.123Z");
    const numericAnchor = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...args, atTime: campusMidnight, locale: "en-us" },
    });
    expect(numericAnchor.isError).not.toBe(true);
    expect(numericAnchor.structuredContent).toMatchObject({
      atTimeMs: campusMidnight,
      timeHint: expect.stringMatching(/Hefei.*Asia\/Shanghai.*UTC\+8/),
      departures: [
        { serviceDate: "2026-12-13", departureAtMs: nextService.departureAtMs },
      ],
    });
    const rest = await request.get("/api/catalog/bus/next", {
      params: { ...args, includeDeparted: "true" },
    });
    await expect(rest).toBeOK();
    expect(rest.headers()["cache-control"]).toContain("no-store");
    expect(await rest.json()).toMatchObject({
      timeZone: "Asia/Shanghai",
      departures: [{ serviceDate: "2026-12-11", status: "departed" }],
      nextAvailableDeparture: { ...nextService, status: "upcoming" },
      nextDeparture: { ...nextService, status: "upcoming" },
    });
    const sunday = await request.get("/api/catalog/bus/next", {
      params: { ...args, atTime: "2026-12-13" },
    });
    await expect(sunday).toBeOK();
    expect(await sunday.json()).toMatchObject({
      atTime: "2026-12-12T16:00:00.000Z",
      nextAvailableDeparture: null,
      nextDeparture: { ...nextService, minutesUntilDeparture: 7 * 60 },
    });
    const afterDeparture = { ...args, atTime: "2026-12-13T07:00:00.1+08:00" };
    const next = {
      departureAtMs: Date.parse("2026-12-13T07:30:00+08:00"),
      status: "upcoming",
    };
    const afterRest = await request.get("/api/catalog/bus/next", {
      params: afterDeparture,
    });
    await expect(afterRest).toBeOK();
    expect(await afterRest.json()).toMatchObject({ nextDeparture: next });
    const afterMcp = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: afterDeparture,
    });
    expect(afterMcp.isError).not.toBe(true);
    expect(afterMcp.structuredContent).toMatchObject({
      atTimeMs: Date.parse(afterDeparture.atTime),
      departures: [next],
    });
    const graphql = await request.post("/api/graphql", {
      data: {
        query: `
          query NextBus($originCampusId: Int!, $destinationCampusId: Int!, $atTime: DateTime!) {
            catalog {
              busNextDeparture(originCampusId: $originCampusId, destinationCampusId: $destinationCampusId, atTime: $atTime) {
                serviceDate
                departureAtMs
                arrivalAtMs
                minutesUntilDeparture
                timeZone
              }
            }
          }
        `,
        variables: args,
      },
    });
    await expect(graphql).toBeOK();
    const graphqlBody = await graphql.json();
    expect(graphqlBody.errors).toBeUndefined();
    expect(graphqlBody.data.catalog.busNextDeparture).toEqual({
      ...nextService,
      timeZone: "Asia/Shanghai",
    });
  } finally {
    await client.close();
  }
});

test("use the published timetable effective on the next service day", async ({
  baseURL,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString)
    throw new Error("The bus workflow needs its isolated database URL");
  const database = new PostgresClient({ connectionString });
  const versionKey = `next-service-${crypto.randomUUID()}`;
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  await database.connect();
  try {
    const campuses = [
      { id: 1, name: "东区", latitude: 31.84, longitude: 117.27 },
      { id: 2, name: "西区", latitude: 31.84, longitude: 117.26 },
      { id: 5, name: "先研院", latitude: 31.83, longitude: 117.13 },
      { id: 433, name: "新园区", latitude: 31.82, longitude: 117.12 },
    ];
    const version = await database.query<{ id: number }>(
      `INSERT INTO "BusScheduleVersion"
        (key, title, checksum, "rawJson", "effectiveFrom", "effectiveUntil", "updatedAt")
      VALUES ($1, 'Sunday timetable', $1, $2, '2036-10-12', '2036-10-12', CURRENT_TIMESTAMP)
      RETURNING id`,
      [versionKey, { campuses, routes: [{ id: 8, campuses }] }],
    );
    expect(version.rows).toHaveLength(1);
    await database.query(
      `INSERT INTO "BusTrip" ("versionId", "routeId", "dayType", position, "stopTimes")
      VALUES ($1, 8, 'sunday', 0, '["9:05", "09:15", null, "09:55"]')`,
      [version.rows[0].id],
    );

    const params = {
      originCampusId: "1",
      destinationCampusId: "2",
      atTime: "2036-10-10T23:00:00+08:00",
    };
    const automatic = await request.get("/api/catalog/bus/next", { params });
    await expect(automatic).toBeOK();
    expect(await automatic.json()).toMatchObject({
      nextDeparture: {
        serviceDate: "2036-10-12",
        departureAtMs: Date.parse("2036-10-12T09:05:00+08:00"),
        minutesUntilDeparture: 34 * 60 + 5,
      },
    });

    // Friday's directory cannot supply a campus introduced on Sunday.
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL)),
    );
    const future = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: {
        originCampusId: 1,
        destinationCampusId: 433,
        atTime: params.atTime,
      },
    });
    expect(future.structuredContent).toMatchObject({
      destinationCampus: null,
      nextAvailableDeparture: {
        serviceDate: "2036-10-12",
        destinationCampus: { id: 433, nameCn: "新园区" },
        arrivalAtMs: Date.parse("2036-10-12T09:55:00+08:00"),
      },
      hint: expect.stringContaining("atTime"),
    });

    const pinned = await request.get("/api/catalog/bus/next", {
      params: { ...params, versionKey: "static-bus-structured" },
    });
    await expect(pinned).toBeOK();
    expect(await pinned.json()).toMatchObject({
      nextDeparture: {
        serviceDate: "2036-10-12",
        departureAtMs: Date.parse("2036-10-12T07:00:00+08:00"),
      },
    });
  } finally {
    try {
      await database.query('DELETE FROM "BusScheduleVersion" WHERE key = $1', [
        versionKey,
      ]);
    } finally {
      await Promise.all([database.end(), client.close()]);
    }
  }
});

test("page through campus links while preserving search order and match counts", async ({
  baseURL,
}) => {
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint));
    const firstPage = await client.callTool({
      name: "catalog_link_list",
      arguments: {},
    });
    expect(firstPage.isError).not.toBe(true);
    expect(firstPage.structuredContent).toMatchObject({
      query: null,
      returned: 20,
      pagination: { page: 1, pageSize: 20, total: expect.any(Number) },
    });
    const { total } = z
      .object({ total: z.number() })
      .parse(firstPage.structuredContent);
    const query = "图书馆";
    const allMatches = await client.callTool({
      name: "catalog_link_list",
      arguments: { query, limit: 100 },
    });
    expect(allMatches.isError).not.toBe(true);
    const matches = z
      .object({
        returned: z.number(),
        links: z.array(z.object({ slug: z.string() })).min(2),
      })
      .parse(allMatches.structuredContent);
    const secondMatch = await client.callTool({
      name: "catalog_link_list",
      arguments: { query, page: 2, limit: 1 },
    });
    expect(secondMatch.isError).not.toBe(true);
    expect(secondMatch.structuredContent).toMatchObject({
      query,
      returned: 1,
      total,
      pagination: {
        page: 2,
        pageSize: 1,
        total: matches.returned,
      },
      links: [matches.links[1]],
    });
  } finally {
    await client.close();
  }
});

test("show activity search facts without audit timestamps in the compact result", async ({
  baseURL,
}) => {
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint));
    const args = { search: "第二课堂示例活动", limit: 1 };
    const compact = await client.callTool({
      name: "catalog_young_event_list",
      arguments: args,
    });
    const full = await client.callTool({
      name: "catalog_young_event_list",
      arguments: { ...args, mode: "full" },
    });
    expect(compact.isError).not.toBe(true);
    expect(full.isError).not.toBe(true);
    expect(compact.structuredContent).toMatchObject({
      success: true,
      pagination: { page: 1, pageSize: 1, total: 1 },
      data: [
        {
          youngId: "dev-scenario-young-event",
          name: "第二课堂示例活动",
          location: "东区图书馆",
          startAtMs: expect.any(Number),
          endAtMs: expect.any(Number),
          requiresSignup: true,
          appliedCount: 5,
          organizingUnit: { name: "Primary Unit" },
        },
      ],
    });
    expect(compact.structuredContent).not.toHaveProperty("data.0.startAt");
    expect(compact.structuredContent).not.toHaveProperty("data.0.createdAtMs");
    expect(compact.structuredContent).not.toHaveProperty("data.0.lastSeenAtMs");
    const {
      data: [event],
    } = z
      .object({
        data: z.array(
          z.object({
            startAt: z.string(),
            startAtMs: z.number().int(),
            createdAt: z.string().nullable(),
            lastSeenAt: z.string().nullable(),
            lastSeenAtMs: z.number().int().nullable(),
          }),
        ),
      })
      .parse(full.structuredContent);
    expect(event.startAtMs).toBe(Date.parse(event.startAt));
    expect(event.lastSeenAtMs).toBe(
      event.lastSeenAt === null ? null : Date.parse(event.lastSeenAt),
    );
    expect(compact.structuredContent).toHaveProperty(
      "data.0.startAtMs",
      event.startAtMs,
    );
  } finally {
    await client.close();
  }
});
