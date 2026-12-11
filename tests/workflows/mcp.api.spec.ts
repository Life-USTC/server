import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { z } from "zod";

for (const mode of ["legacy", "auto"] as const) {
  test(`discover and use public MCP tools over ${mode} Streamable HTTP`, async ({
    baseURL,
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
        expect(Buffer.byteLength(JSON.stringify(listing))).toBeLessThan(
          750_000,
        );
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

test("plan a shuttle after the last Friday bus with a dated Sunday departure", async ({
  baseURL,
}) => {
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint));
    const args = {
      originCampusId: 1,
      destinationCampusId: 2,
      atTime: "2026-12-11T23:00:00+08:00",
      versionKey: "static-bus-structured",
      limit: 1,
    };
    for (const mode of ["default", "full"] as const) {
      const result = await client.callTool({
        name: "catalog_bus_departure_next",
        arguments: { ...args, mode },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        departures: [],
        timeZone: "Asia/Shanghai",
        hint: expect.stringContaining("atTime"),
        nextAvailableDeparture: {
          dayType: "sunday",
          serviceDate: "2026-12-13",
          departureAtMs: Date.parse("2026-12-13T07:00:00+08:00"),
          arrivalAtMs: Date.parse("2026-12-13T07:10:00+08:00"),
          minutesUntilDeparture: 32 * 60,
        },
      });
    }
    const dateOnly = await client.callTool({
      name: "catalog_bus_departure_next",
      arguments: { ...args, atTime: "2026-12-13" },
    });
    expect(dateOnly.isError).not.toBe(true);
    expect(dateOnly.structuredContent).toMatchObject({
      atTime: "2026-12-12T16:00:00.000Z",
      departures: [
        {
          serviceDate: "2026-12-13",
          departureAtMs: Date.parse("2026-12-13T07:00:00+08:00"),
        },
      ],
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
          startAt: expect.any(String),
          endAt: expect.any(String),
          requiresSignup: true,
          appliedCount: 5,
          organizingUnit: { name: "Primary Unit" },
        },
      ],
    });
    expect(compact.structuredContent).not.toHaveProperty("data.0.createdAt");
    expect(compact.structuredContent).not.toHaveProperty("data.0.lastSeenAt");
    expect(full.structuredContent).toHaveProperty("data.0.createdAt");
    expect(full.structuredContent).toHaveProperty("data.0.lastSeenAt");
  } finally {
    await client.close();
  }
});
