import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import {
  SHELL_BOOTSTRAP_PATH,
  sectionViewerPath,
} from "@/lib/navigation/internal-routes";

test("public catalog details keep their anonymous state for signed-in visitors", async ({
  baseURL,
  playwright,
  request,
}) => {
  if (!baseURL) throw new Error("Missing workflow origin");
  const chinese = await request.get("/catalog/sections", {
    headers: { "Accept-Language": "zh-CN" },
  });
  await expect(chinese).toBeOK();
  expect(await chinese.text()).toContain("东校区");

  const headers = { "Accept-Language": "en-US" };
  const signedIn = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL, ...headers },
  });
  try {
    await expect(
      await signedIn.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const bootstrap = await signedIn.get(SHELL_BOOTSTRAP_PATH);
    await expect(bootstrap).toBeOK();
    expect(bootstrap.headers()["cache-control"]).toContain("no-store");
    const { viewer } = await bootstrap.json();
    expect(viewer).toMatchObject({
      id: expect.any(String),
      username: "dev-admin",
      isAdmin: true,
    });

    for (const [path, name] of [
      ["/catalog/courses/9901002", "Introduction to Astrophysics"],
      ["/catalog/teachers/1", "Lin Jingqiang"],
      ["/catalog/sections/9902002", "ASTRON1501.01"],
    ]) {
      const navigation = `${path}/__data.json`;
      const [guestPage, signedPage, guestData, signedData] = await Promise.all([
        request.get(path, { headers }),
        signedIn.get(path),
        request.get(navigation, { headers }),
        signedIn.get(navigation),
      ]);
      for (const response of [guestPage, signedPage, guestData, signedData]) {
        await expect(response).toBeOK();
      }
      for (const page of [guestPage, signedPage]) {
        expect(page.headers()["content-type"]).toContain("text/html");
        const html = await page.text();
        expect(html).toContain(name);
        expect(html).not.toContain(viewer.id);
      }
      const publicData = await guestData.json();
      expect(publicData).toMatchObject({ type: "data" });
      expect(JSON.stringify(publicData)).toContain("isAuthenticated");
      expect(JSON.stringify(publicData)).not.toContain(viewer.id);
      expect(await signedData.json()).toEqual(publicData);
    }

    const section = await signedIn.get(sectionViewerPath(9902002));
    await expect(section).toBeOK();
    expect(section.headers()["cache-control"]).toContain("no-store");
    expect(await section.json()).toMatchObject({
      viewer: { signedIn: true },
      homeworkData: {
        viewer: { userId: viewer.id, isAuthenticated: true, isAdmin: true },
      },
    });
  } finally {
    await signedIn.dispose();
  }
});

test("only the history tab sends course and teacher offerings", async ({
  request,
}) => {
  for (const root of ["/catalog/courses/9901001", "/catalog/teachers/1"]) {
    // Read the same cached core before and after a non-history projection.
    for (const tab of [
      "/sections",
      "",
      "/introduction",
      "/comments",
      "/overview",
      "/sections",
    ]) {
      for (const suffix of ["", "/__data.json"]) {
        const response = await request.get(root + tab + suffix);
        await expect(response).toBeOK();
        const body = await response.text();
        expect(body.includes("IS3003.01"), response.url()).toBe(
          tab === "/sections",
        );
      }
    }
  }
});

test("public metadata advertises the languages used by its filter dictionaries", async ({
  request,
}) => {
  const path = "/api/catalog/metadata";
  const contract = await request.get("/api/openapi");
  await expect(contract).toBeOK();
  const operation = (await contract.json()).paths[path].get;
  expect(operation.operationId).toBe("getMetadata");
  const locale = operation.parameters.find(
    (param: { name: string }) => param.name === "locale",
  );
  expect(locale).toMatchObject({
    in: "query",
    schema: { type: "string", default: "zh-cn", enum: ["en-us", "zh-cn"] },
  });
  expect(locale.required).not.toBe(true);

  for (const [query, otherLanguage, namePrimary] of [
    ["", "en-us", "高新区"],
    ["?locale=en-us", "zh-cn", "Gaoxin Campus"],
    ["?locale=zh-cn", "en-us", "高新区"],
  ]) {
    const response = await request.get(path + query, {
      headers: {
        Cookie: `NEXT_LOCALE=${otherLanguage}`,
        "Accept-Language": otherLanguage,
      },
    });
    await expect(response).toBeOK();
    expect(response.headers()["cache-control"]).toContain("public");
    expect((await response.json()).campuses).toContainEqual(
      expect.objectContaining({ jwId: 63, namePrimary }),
    );
  }

  for (const locale of ["", "fr-fr"]) {
    const response = await request.get(path, { params: { locale } });
    expect(response.status()).toBe(400);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(await response.json()).toEqual({ error: "Invalid locale" });
  }
});

test("a public term index keeps upstream identities and only the fields needed for local matching", async ({
  request,
}) => {
  const path = (id: number | string) =>
    `/api/catalog/semesters/${id}/section-index`;
  const contract = await request.get("/api/openapi");
  await expect(contract).toBeOK();
  const route = (await contract.json()).paths[
    "/api/catalog/semesters/{jwId}/section-index"
  ].get;
  expect(route.operationId).toBe("getSemesterSectionIndex");
  expect(route.parameters).toMatchObject([
    { in: "path", name: "jwId", required: true },
  ]);

  const spring = await request.get(path(9900001));
  await expect(spring).toBeOK();
  expect(spring.headers()["cache-control"]).toContain("public");
  expect(spring.headers()["cache-tag"]).toBe("catalog");
  expect(spring.headers()["set-cookie"]).toBeUndefined();
  const index = await spring.json();
  // The other term also offers IS3003. Retired section 9902006 stays out of discovery.
  expect(index).toEqual({
    semesterJwId: 9900001,
    sections: [
      {
        jwId: 9902001,
        code: "IS3003.01",
        course: { code: "IS3003", nameCn: "密码工程原理与实践" },
        teachers: [{ nameCn: "林璟锵" }, { nameCn: "王伟" }],
      },
      {
        jwId: 9902002,
        code: "ASTRON1501.01",
        course: { code: "ASTRON1501", nameCn: "天体物理概观" },
        teachers: [{ nameCn: "王伟" }],
      },
      {
        jwId: 9902003,
        code: "ENVS3002.01",
        course: { code: "ENVS3002", nameCn: "环境微生物学" },
        teachers: [{ nameCn: "童中华" }],
      },
    ],
  });
  const previous = await request.get(path(9900000));
  await expect(previous).toBeOK();
  expect(await previous.json()).toMatchObject({
    semesterJwId: 9900000,
    sections: [
      { jwId: 9902004 },
      { jwId: 9902005, code: "IS3003.02", teachers: [] },
    ],
  });

  const en = await request.get(path(9900001), {
    headers: { Cookie: "NEXT_LOCALE=en-us", "Accept-Language": "en-US" },
  });
  await expect(en).toBeOK();
  expect(await en.json()).toEqual(index);
  expect(en.headers()["cache-control"]).toBe(spring.headers()["cache-control"]);

  for (const url of [
    path(0),
    path(-1),
    path(1.5),
    path("current"),
    path(2147483648),
    `${path(9900001)}?page=1`,
  ]) {
    const response = await request.get(url);
    expect(response.status()).toBe(400);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
  }
  const absent = await request.get(path(2147483647));
  expect(absent.status()).toBe(404);
  expect(absent.headers()["cache-control"]).toBe("private, no-store");
});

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
    { kind: "section", filter: { search: "campus:gaoxin" }, ids: [4] },
    {
      kind: "section",
      filter: { search: 'campus:"Gaoxin Campus"', teacherCount: 1 },
      ids: [4],
    },
    {
      kind: "section",
      filter: { search: "campus:Gaoxin", teacherCount: 2 },
      ids: [],
    },
    { kind: "section", filter: { search: 'campus:"Gaoxin Campus"' }, ids: [4] },
    { kind: "section", filter: { search: "campus:高新区" }, ids: [4] },
    {
      kind: "section",
      filter: { search: 'campus:"high and new  campus"' },
      ids: [4],
    },
    {
      kind: "section",
      filter: { search: "campus:Gaoxin", campusId: 1 },
      ids: [],
    },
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
    // One co-taught section, three with one teacher and one without.
    // A retired section without teachers is never a discovery result.
    ...[
      { teacherCount: 0, teacherCountOp: "lte" },
      { teacherCount: 1, teacherCountOp: "lt" },
      { teacherCount: 0, teacherCountOp: "between", teacherCountMax: 0 },
    ].map((filter) => ({ kind: "section", filter, ids: [5] })),
    ...[
      { teacherCount: 0, teacherCountOp: "ne" },
      { teacherCount: 0, teacherCountOp: "gt" },
      { teacherCount: 1, teacherCountOp: "gte" },
    ].map((filter) => ({ kind: "section", filter, ids: [2, 1, 4, 3] })),
    {
      kind: "section",
      filter: { teacherCount: 0, teacherCountOp: "gte" },
      ids: [2, 1, 4, 3, 5],
    },
    {
      kind: "section",
      filter: { teacherCount: 0, teacherCountOp: "lt" },
      ids: [],
    },
    { kind: "section", filter: { teacherId: 1, teacherCount: 2 }, ids: [2] },
    {
      kind: "section",
      filter: { teacherCode: "T2401001", teacherCount: 1 },
      ids: [3],
    },
    {
      kind: "section",
      filter: {
        teacherCount: 1,
        teacherCountOp: "between",
        teacherCountMax: 2,
        sort: "teacher",
        order: "asc",
      },
      ids: [1, 4, 3, 2],
    },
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

    await test.step("show the campus label alongside the original registrar names", async () => {
      for (const locale of ["zh-cn", "en-us"]) {
        const detail = await request.get("/api/catalog/sections/9902003", {
          params: { locale },
        });
        await expect(detail).toBeOK();
        expect((await detail.json()).campus).toEqual({
          id: 2,
          jwId: 63,
          code: "9",
          nameCn: "高新区",
          nameEn: "high and new  campus",
          namePrimary: locale === "en-us" ? "Gaoxin Campus" : "高新区",
          nameSecondary: locale === "en-us" ? "高新区" : "Gaoxin Campus",
        });
      }
    });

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

test("section detail gives the same room and custom venue as its schedule", async ({
  request,
  baseURL,
}) => {
  const path = "/api/catalog/sections/9902001";
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "section-venues", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { origin: endpoint.origin } },
      }),
    );
    for (const locale of ["zh-cn", "en-us"]) {
      const lab = "西区电三楼计院机房516 519";
      const rooms = [
        {
          id: 1,
          jwId: 9910031,
          code: "101",
          nameCn: "一教101",
          nameEn: "Room 101",
        },
        { id: 2, jwId: 9910032, code: lab, nameCn: lab, nameEn: "516 519" },
      ].map((room) => ({
        ...room,
        namePrimary: locale === "en-us" ? room.nameEn : room.nameCn,
        nameSecondary: locale === "en-us" ? room.nameCn : room.nameEn,
      }));
      const times = await request.get(`${path}/schedules`, {
        params: { locale },
      });
      await expect(times).toBeOK();
      const meetings: { id: number; roomId: number | null }[] =
        await times.json();
      expect(meetings).toHaveLength(3);
      for (const room of rooms) {
        expect(meetings).toContainEqual(
          expect.objectContaining({
            roomId: room.id,
            room: expect.objectContaining(room),
          }),
        );
      }
      expect(meetings).toContainEqual(
        expect.objectContaining({
          roomId: null,
          room: null,
          customPlace: "东校区体育场",
        }),
      );
      const detail = await request.get(path, { params: { locale } });
      await expect(detail).toBeOK();
      const { schedules } = await detail.json();
      expect(schedules).toHaveLength(meetings.length);
      const venues = meetings.map(({ id, roomId }) =>
        expect.objectContaining({
          id,
          roomId,
          ...(roomId === null
            ? { room: null, customPlace: "东校区体育场" }
            : {
                room: rooms.find((item) => item.id === roomId),
                customPlace: null,
              }),
        }),
      );
      expect(schedules).toEqual(expect.arrayContaining(venues));
      const subset = await request.get(path, {
        params: { locale, includeSchedules: true },
      });
      await expect(subset).toBeOK();
      expect(await subset.json()).toMatchObject({
        schedules,
        exams: [],
        teacherAssignments: [],
      });
      const exams = await request.get(path, {
        params: { locale, includeExams: true },
      });
      await expect(exams).toBeOK();
      expect(await exams.json()).toMatchObject({
        schedules: [],
        scheduleGroups: [],
      });
      const full = await client.callTool({
        name: "catalog_section_get",
        arguments: { jwId: 9902001, mode: "full", locale },
      });
      expect(full.isError).not.toBe(true);
      expect(full.structuredContent).toMatchObject({
        found: true,
        section: { schedules: expect.arrayContaining(venues) },
      });
    }
  } finally {
    await client.close();
  }
});
