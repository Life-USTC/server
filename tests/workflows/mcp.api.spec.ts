import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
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
        const { mcpToolPoint } = await import("@/lib/metrics/usage-points");
        for (const { name } of listing.tools) {
          const point = mcpToolPoint(name, "success", 14);
          expect(point).toEqual({
            indexes: [`tool:${name}`],
            blobs: [
              "mcp_tool_v1",
              name,
              expect.stringMatching(
                /^(public_read|authorized_read|write|graphql)$/,
              ),
              "success",
            ],
            doubles: [14],
          });
        }
        for (const [name, access] of [
          ["catalog_course_get", "public_read"],
          ["workspace_snapshot_get", "authorized_read"],
          ["workspace_subscription_add", "write"],
          ["graphql_operation_run", "graphql"],
        ])
          expect(mcpToolPoint(name, "tool_error", 0)?.blobs).toEqual([
            "mcp_tool_v1",
            name,
            access,
            "tool_error",
          ]);
        expect(
          mcpToolPoint("catalog_unknown", "handler_error", 1),
        ).toBeUndefined();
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
        const runner = listing.tools.find(
          (tool) => tool.name === "graphql_operation_run",
        );
        expect(runner?.inputSchema).toMatchObject({
          properties: {
            operationId: {
              enum: expect.arrayContaining([
                "catalog.course.section.list.v1",
                "catalog.teacher.section.list.v1",
              ]),
            },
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
      await test.step("reject invalid history pages and distinguish missing parents", async () => {
        for (const [domain, key] of [
          ["course", "jwId"],
          ["teacher", "id"],
        ] as const) {
          const name = `catalog_${domain}_section_list`;
          const id = 2_147_483_647;
          const missing = await client.callTool({
            name,
            arguments: { [key]: id },
          });
          expect(missing).toMatchObject({
            isError: true,
            structuredContent: {
              success: false,
              error: "not_found",
              found: false,
            },
          });
          for (const input of [{ page: 0 }, { limit: 101 }, { [key]: 0 }]) {
            expect(
              (
                await client.callTool({
                  name,
                  arguments: { [key]: id, ...input },
                })
              ).isError,
            ).toBe(true);
          }
          const query = `query History($id:Int!,$page:PageInput) { catalog { history: ${domain}Sections(${key}: $id,page:$page){pageInfo{total}} } }`;
          const absent = await request.post("/api/graphql", {
            data: { query, variables: { id } },
          });
          expect(await absent.json()).toEqual({
            data: { catalog: { history: null } },
          });
          for (const variables of [
            { id, page: { page: 0 } },
            { id, page: { pageSize: 101 } },
            { id: 0 },
          ]) {
            const invalid = await request.post("/api/graphql", {
              data: { query, variables },
            });
            expect(await invalid.json()).toMatchObject({
              errors: [{ extensions: { code: "BAD_USER_INPUT" } }],
            });
          }
        }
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
          arrivalAtMs: Date.parse("2026-12-13T07:00:00+08:00"),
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

test("plan a shuttle after the last Friday bus with a dated Saturday departure", async ({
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
      serviceDate: "2026-12-12",
      departureAtMs: Date.parse("2026-12-12T06:50:00+08:00"),
      arrivalAtMs: Date.parse("2026-12-12T07:00:00+08:00"),
      minutesUntilDeparture: 7 * 60 + 50,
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
          dayType: "saturday",
        },
      });
      if (mode === "full") {
        expect(result.structuredContent).toHaveProperty("atTime");
        expect(result.structuredContent).toHaveProperty(
          "nextAvailableDeparture.departureTime",
          "06:50",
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
      arguments: { ...args, atTime: "2026-12-12" },
    });
    expect(dateOnly.isError).not.toBe(true);
    expect(dateOnly.structuredContent).toMatchObject({
      atTimeMs: Date.parse("2026-12-11T16:00:00.000Z"),
      departures: [
        {
          serviceDate: "2026-12-12",
          departureAtMs: Date.parse("2026-12-12T06:50:00+08:00"),
        },
      ],
    });
    const campusMidnight = Date.parse("2026-12-11T16:00:00.123Z");
    const numericAnchor = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...args, atTime: campusMidnight, locale: "en-us" },
    });
    expect(numericAnchor.isError).not.toBe(true);
    expect(numericAnchor.structuredContent).toMatchObject({
      atTimeMs: campusMidnight,
      timeHint: expect.stringMatching(/Hefei.*Asia\/Shanghai.*UTC\+8/),
      departures: [
        { serviceDate: "2026-12-12", departureAtMs: nextService.departureAtMs },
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
    const saturday = await request.get("/api/catalog/bus/next", {
      params: { ...args, atTime: "2026-12-12" },
    });
    await expect(saturday).toBeOK();
    expect(await saturday.json()).toMatchObject({
      atTime: "2026-12-11T16:00:00.000Z",
      nextAvailableDeparture: null,
      nextDeparture: { ...nextService, minutesUntilDeparture: 6 * 60 + 50 },
    });
    const afterDeparture = { ...args, atTime: "2026-12-12T06:50:00.1+08:00" };
    const next = {
      departureAtMs: Date.parse("2026-12-12T07:30:00+08:00"),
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

test("newly published stops and the first trip after a timetable change work without activation", async ({
  baseURL,
  request,
}) => {
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  const params = {
    originCampusId: 7,
    destinationCampusId: 1,
    atTime: "2026-12-20T22:10:00+08:00",
  };
  for (const [versionKey, time] of [
    [null, "07:10"],
    ["hefei-2026-12-21", "07:10"],
    ["static-bus-structured", "09:10"],
  ] as const) {
    const response = await request.get("/api/catalog/bus/next", {
      params: { ...params, ...(versionKey && { versionKey }) },
    });
    await expect(response).toBeOK();
    expect(await response.json()).toMatchObject({
      nextDeparture: {
        serviceDate: "2026-12-21",
        departureAtMs: Date.parse(`2026-12-21T${time}:00+08:00`),
      },
    });
  }
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL)),
    );
    const future = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...params, originCampusId: 9 },
    });
    expect(future.isError).not.toBe(true);
    expect(future.structuredContent).toMatchObject({
      originCampus: { id: 9, nameCn: "高新南门" },
      departures: [],
      nextAvailableDeparture: {
        serviceDate: "2026-12-21",
        departureAtMs: Date.parse("2026-12-21T07:20:00+08:00"),
        arrivalAtMs: Date.parse("2026-12-21T08:10:00+08:00"),
      },
      hint: expect.stringContaining("atTime"),
    });
  } finally {
    await client.close();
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
