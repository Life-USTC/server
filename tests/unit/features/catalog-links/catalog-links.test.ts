import { describe, expect, it } from "vitest";
import {
  linkMatchesTokens,
  searchQueryToTokens,
} from "@/features/catalog-links/lib/catalog-link-search";
import {
  CATALOG_LINK_GROUPS,
  localizeCatalogLink,
  recommendCatalogLinks,
  USTC_CATALOG_LINKS,
} from "@/features/catalog-links/lib/catalog-links";
import { buildCatalogLinkSummaries } from "@/features/catalog-links/server/catalog-link-selection";

describe("仪表盘链接推荐", () => {
  it("按点击次数降序返回链接", () => {
    const result = recommendCatalogLinks({
      mail: 2,
      jw: 8,
      library: 3,
      network: 1,
    });

    expect(result.map((item) => item.slug)).toEqual(["jw", "library", "mail"]);
  });

  it("无历史记录时回退到确定性顺序", () => {
    const result = recommendCatalogLinks({});

    expect(result).toHaveLength(3);
    expect(
      result.every((item) =>
        USTC_CATALOG_LINKS.some((link) => link.slug === item.slug),
      ),
    ).toBe(true);
  });

  it("支持排除 slug 和自定义数量限制", () => {
    const result = recommendCatalogLinks(
      {
        jw: 10,
        library: 7,
        mail: 6,
        official: 2,
      },
      { excludeSlugs: ["jw", "library"], limit: 2 },
    );

    expect(result.map((item) => item.slug)).toEqual(["mail", "official"]);
  });

  it("要求每个链接都有英文目录标签", () => {
    for (const link of USTC_CATALOG_LINKS) {
      expect(link.localizations["en-us"]?.title, link.slug).toBeTruthy();
      expect(link.localizations["en-us"]?.description, link.slug).toBeTruthy();
    }
  });

  it("保持目录 slug、URL 和分组完整", () => {
    const catalogSlugs = USTC_CATALOG_LINKS.map((link) => link.slug);
    const catalogUrls = USTC_CATALOG_LINKS.map((link) => link.url);
    const groupedSlugs = Object.values(CATALOG_LINK_GROUPS).flat();

    expect(new Set(catalogSlugs).size).toBe(catalogSlugs.length);
    expect(new Set(catalogUrls).size).toBe(catalogUrls.length);
    expect(new Set(groupedSlugs).size).toBe(groupedSlugs.length);
    expect([...groupedSlugs].sort()).toEqual([...catalogSlugs].sort());
  });

  it("移除失效入口并使用当前正版软件地址", () => {
    const linksBySlug = new Map(
      USTC_CATALOG_LINKS.map((link) => [link.slug, link]),
    );

    expect(linksBySlug.has("campus-wiki")).toBe(false);
    expect(linksBySlug.has("payment-system")).toBe(false);
    expect(linksBySlug.has("history-culture")).toBe(false);
    expect(linksBySlug.get("licensed-software")?.url).toBe(
      "https://software.ustc.edu.cn/",
    );
  });

  it("收录首批核验后的校园入口", () => {
    const expectedUrls = {
      blackboard: "https://www.bb.ustc.edu.cn/",
      "career-services": "https://www.job.ustc.edu.cn/",
      "faculty-homepages": "https://faculty.ustc.edu.cn/",
      "graduate-admissions": "https://yz.ustc.edu.cn/",
      "network-center": "https://ustcnet.ustc.edu.cn/",
      repair: "https://baoxiu.ustc.edu.cn/",
      "undergraduate-school": "https://ugs.ustc.edu.cn/",
      "ustc-news": "https://news.ustc.edu.cn/",
    };
    const linksBySlug = new Map(
      USTC_CATALOG_LINKS.map((link) => [link.slug, link]),
    );

    for (const [slug, url] of Object.entries(expectedUrls)) {
      expect(linksBySlug.get(slug)?.url, slug).toBe(url);
    }
  });

  it("按地区设置投影仪表盘链接标签", () => {
    const mail = USTC_CATALOG_LINKS.find((link) => link.slug === "mail");
    expect(mail).toBeDefined();
    if (!mail) throw new Error("mail link missing");

    expect(localizeCatalogLink(mail, "zh-cn")).toMatchObject({
      title: "邮箱",
      description: "USTC 邮件系统。",
    });
    expect(localizeCatalogLink(mail, "en-us")).toMatchObject({
      title: "USTC Email",
      description: "USTC email service.",
    });
  });

  it("根据本地化链接标签构建搜索摘要", () => {
    const zhLinks = buildCatalogLinkSummaries({}, new Set(), "zh-cn");
    const enLinks = buildCatalogLinkSummaries({}, new Set(), "en-us");
    const zhMail = zhLinks.catalogLinks.find((link) => link.slug === "mail");
    const enMail = enLinks.catalogLinks.find((link) => link.slug === "mail");

    expect(zhMail?.title).toBe("邮箱");
    expect(enMail?.title).toBe("USTC Email");
    expect(
      zhMail
        ? linkMatchesTokens(zhMail, searchQueryToTokens("youxiang"))
        : false,
    ).toBe(true);
    expect(
      enMail ? linkMatchesTokens(enMail, searchQueryToTokens("email")) : false,
    ).toBe(true);
  });

  it("可以按 URL 和域名搜索链接", () => {
    const { catalogLinks } = buildCatalogLinkSummaries({}, new Set(), "zh-cn");
    const faculty = catalogLinks.find(
      (link) => link.slug === "faculty-homepages",
    );

    expect(faculty).toBeDefined();
    expect(
      faculty
        ? linkMatchesTokens(faculty, searchQueryToTokens("faculty.ustc.edu.cn"))
        : false,
    ).toBe(true);
    expect(
      faculty
        ? linkMatchesTokens(faculty, searchQueryToTokens("faculty ustc"))
        : false,
    ).toBe(true);
  });
});

it("catalog-link.search-fuzzy", () => {
  const { catalogLinks } = buildCatalogLinkSummaries({}, new Set(), "zh-cn");
  const mail = catalogLinks.find((link) => link.slug === "mail");
  if (!mail) throw new Error("Missing mail link");
  for (const query of [
    "邮箱",
    "youxiang",
    "YOUXIANG",
    "  you  xiang  ",
    "\tUSTC\n邮箱 ",
    "mail.ustc.edu.cn",
  ]) {
    expect(linkMatchesTokens(mail, searchQueryToTokens(query)), query).toBe(
      true,
    );
  }
  for (const query of ["邮箱 no-such-token", "youxang", "图书馆"]) {
    expect(linkMatchesTokens(mail, searchQueryToTokens(query)), query).toBe(
      false,
    );
  }
  expect(linkMatchesTokens(mail, searchQueryToTokens(" \t\n"))).toBe(true);
});

describe("public link search across transports", () => {
  it.each([
    ["zh-cn", "  youxiang  ", "邮箱"],
    ["en-us", "  EMAIL   ustc  ", "USTC Email"],
  ] as const)(
    "preserves %s search and localization",
    async (locale, query, title) => {
      const [
        { getCatalogLinksRoute },
        { createGraphqlYoga },
        { listCatalogLinksTool },
      ] = await Promise.all([
        import("@/lib/api/routes/catalog-link-routes"),
        import("@/lib/graphql/server"),
        import("@/lib/mcp/tools/workspace/workspace-link-tool-actions"),
      ]);
      const url = new URL("https://life.example/api/catalog/links");
      url.searchParams.set("locale", locale);
      url.searchParams.set("query", query);
      const rest = await getCatalogLinksRoute(new Request(url)).json();
      const response = await createGraphqlYoga(false).fetch(
        "https://life.example/api/graphql",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            query:
              "query($query: String) { catalog { links(query: $query) { slug title } } }",
            variables: { query },
          }),
        },
        { locals: { locale }, principal: { kind: "anonymous" } },
      );
      const gql = await response.json();
      const mcp = await listCatalogLinksTool({ locale, query });
      expect(response.status).toBe(200);
      expect(gql.errors).toBeUndefined();
      const expected = [{ slug: "mail", title }];
      const identity = (links: { slug: string; title: string }[]) =>
        links.map(({ slug, title }) => ({ slug, title }));
      expect(identity(rest.links)).toEqual(expected);
      expect(gql.data.catalog.links).toEqual(expected);
      expect(
        identity(
          (
            mcp.structuredContent as {
              links: { slug: string; title: string }[];
            }
          ).links,
        ),
      ).toEqual(expected);
      expect(rest.links[0]).not.toHaveProperty("isPinned");
      expect(rest.links[0]).not.toHaveProperty("clickCount");
    },
  );
});
