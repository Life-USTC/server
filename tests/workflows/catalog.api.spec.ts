import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";

test("filter and page the same public catalog across REST, GraphQL and MCP", async ({
  baseURL,
  request,
}) => {
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "catalog-workflow", version: "1.0.0" });
  const sections = {
    semesterIds: [2, 1, 1],
    teacherCount: 1,
    teacherCountOp: "gte",
    credits: 2,
    creditsOp: "between",
    creditsMax: 3,
    sort: "code",
    order: "desc",
  };
  const selections = [
    {
      kind: "course",
      filter: {
        name: "Astrophysics",
        code: "ASTRON",
        categoryIds: [2, 1],
        classTypeIds: [1],
        educationLevelIds: [1],
      },
      ids: [1],
    },
    {
      kind: "course",
      filter: { categoryId: 1, categoryIds: [2] },
      ids: [],
    },
    {
      kind: "teacher",
      filter: {
        code: "T240100",
        teacherTitleIds: [1, 2],
        departmentIds: [1],
        sectionCount: 1,
        sectionCountOp: "between",
        sectionCountMax: 1,
      },
      ids: [3],
    },
    {
      kind: "teacher",
      filter: { departmentId: 1, departmentIds: [2] },
      ids: [],
    },
    { kind: "section", filter: sections, ids: [2, 4, 1] },
    {
      kind: "section",
      filter: {
        semesterId: 2,
        semesterIds: [1, 2],
        campusIds: [1],
        courseCode: "IS3003",
      },
      ids: [5],
    },
    { kind: "section", filter: { semesterId: 2, semesterIds: [1] }, ids: [] },
    {
      kind: "section",
      filter: { teacherCode: "T2401001", sort: "teacher", order: "asc" },
      ids: [3, 2],
    },
    { kind: "section", filter: { teacherCount: 0 }, ids: [5] },
  ];
  try {
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { origin: endpoint.origin } },
      }),
    );
    for (const { kind, filter, ids } of selections) {
      const field = `${kind}s`;
      const type = `${kind[0].toUpperCase()}${kind.slice(1)}Filter`;
      const params = Object.fromEntries(
        Object.entries(filter).map(([key, value]) => [key, String(value)]),
      );
      const pageSize = 2;
      const totalPages = Math.max(1, Math.ceil(ids.length / pageSize));
      for (let page = 1; page <= totalPages; page++) {
        const data = ids
          .slice((page - 1) * pageSize, page * pageSize)
          .map((id) => ({ id }));
        const pagination = { page, pageSize, total: ids.length, totalPages };
        const rest = await request.get(`/api/catalog/${field}`, {
          params: { ...params, pageSize, page },
        });
        await expect(rest).toBeOK();
        expect(await rest.json()).toMatchObject({ data, pagination });

        const graph = await request.post("/api/graphql", {
          data: {
            query: `query Browse($filter: ${type}, $page: PageInput) {
              catalog { ${field}(filter: $filter, page: $page) {
                items { id } pageInfo { page pageSize total totalPages hasNextPage }
              } }
            }`,
            variables: { filter, page: { pageSize, page } },
          },
        });
        await expect(graph).toBeOK();
        expect(await graph.json()).toEqual({
          data: {
            catalog: {
              [field]: {
                items: data,
                pageInfo: { ...pagination, hasNextPage: page < totalPages },
              },
            },
          },
        });

        const result = await client.callTool({
          name: `catalog_${kind}_search`,
          arguments: { ...filter, limit: pageSize, page },
        });
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({
          success: true,
          data,
          pagination,
        });
      }
    }

    await test.step("search localized campus links and page their matches", async () => {
      for (const [locale, query] of [
        ["en-us", " library  lib."],
        ["zh-cn", "tushuguan"],
      ]) {
        const response = await request.get("/api/catalog/links", {
          params: { query, locale },
        });
        await expect(response).toBeOK();
        const { links } = await response.json();
        expect(links[0]).toMatchObject({
          slug: "library",
          title: locale === "en-us" ? "Library" : "图书馆",
        });
        const graph = await request.post("/api/graphql", {
          headers: { "accept-language": locale },
          data: {
            query:
              "query Links($query: String!) { catalog { links(query: $query) { slug title url } } }",
            variables: { query },
          },
        });
        await expect(graph).toBeOK();
        const { data } = await graph.json();
        expect(links).toMatchObject(data.catalog.links);
        const result = await client.callTool({
          name: "catalog_link_list",
          arguments: { query, locale, limit: 1 },
        });
        expect(result.structuredContent).toMatchObject({
          returned: 1,
          links: [data.catalog.links[0]],
          pagination: { total: links.length },
        });
      }
    });

    await test.step("reject malformed conditions before broadening a search", async () => {
      for (const filter of [
        { limitCount: 55, limitCountMax: 30, limitCountOp: "between" },
        { teacherCountOp: "gte" },
        { credits: 3, creditsOp: "between" },
        { campusIds: [0, 1] },
        { semesterIds: Array(101).fill(1) },
        { jwIds: Array(101).fill(9902001) },
        { ids: [1, -2] },
        { courseId: 0 },
      ]) {
        const params = Object.fromEntries(
          Object.entries(filter).map(([key, value]) => [key, String(value)]),
        );
        expect(
          (await request.get("/api/catalog/sections", { params })).status(),
        ).toBe(400);
        const graph = await request.post("/api/graphql", {
          data: {
            query:
              "query($filter: SectionFilter) { catalog { sections(filter: $filter) { items { id } } } }",
            variables: { filter },
          },
        });
        expect(await graph.json()).toMatchObject({
          errors: [{ extensions: { code: "BAD_USER_INPUT" } }],
        });
        const mcp = await client.callTool({
          name: "catalog_section_search",
          arguments: filter,
        });
        expect(mcp.isError).toBe(true);
      }
    });
  } finally {
    await client.close();
  }
});

test("Young module codes, legacy labels and full names select the same activities", async ({
  baseURL,
  request,
}) => {
  const path = "/api/catalog/young-events";
  const search = "五育活动";
  for (const [moduleCode, short] of [
    ["d", "德"],
    ["z", "智"],
    ["t", "体"],
    ["m", "美"],
    ["l", "劳"],
  ]) {
    const label = `${short}育`;
    for (const value of [moduleCode, short, label]) {
      const response = await request.get(path, {
        params: { search, module: value },
      });
      await expect(response).toBeOK();
      expect(await response.json()).toMatchObject({
        data: [
          {
            youngId: `dev-young-module-${moduleCode}`,
            moduleCode,
            module: label,
            category: "单次项目",
          },
        ],
        pagination: { total: 1 },
      });
    }
  }

  const excluded = await request.get(path, {
    params: { search, module: "美育", category: "系列项目" },
  });
  expect(await excluded.json()).toMatchObject({
    data: [],
    pagination: { total: 0 },
  });

  const legacy = await request.get(path, {
    params: { search: "模块兼容", module: "m" },
  });
  expect(await legacy.json()).toMatchObject({
    data: expect.arrayContaining([
      expect.objectContaining({
        youngId: "dev-young-legacy-module-label",
        module: "美育",
      }),
      expect.objectContaining({
        youngId: "dev-young-legacy-module-new",
        module: "美育",
      }),
    ]),
    pagination: { total: 2 },
  });
  const other = await request.get(path, {
    params: { search: "模块兼容", module: "其他" },
  });
  expect(await other.json()).toMatchObject({
    data: [{ moduleCode: "campus", module: "其他" }],
    pagination: { total: 1 },
  });

  const graph = await request.post("/api/graphql", {
    data: {
      query: `query Activities($filter: YoungEventFilter) {
        catalog { youngEvents(filter: $filter) {
          items { youngId moduleCode module } pageInfo { total }
        } }
      }`,
      variables: { filter: { search: "模块兼容", module: "德育" } },
    },
  });
  await expect(graph).toBeOK();
  expect(await graph.json()).toEqual({
    data: {
      catalog: {
        youngEvents: {
          items: [
            {
              youngId: "dev-young-legacy-module-conflict",
              moduleCode: "d",
              module: "德育",
            },
          ],
          pageInfo: { total: 1 },
        },
      },
    },
  });

  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "catalog-workflow", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { origin: endpoint.origin } },
      }),
    );
    const result = await client.callTool({
      name: "catalog_young_event_list",
      arguments: { search, module: "m", mode: "full" },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      data: [
        { youngId: "dev-young-module-m", moduleCode: "m", module: "美育" },
      ],
      pagination: { total: 1 },
    });
  } finally {
    await client.close();
  }
});
