import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

test("WeChat accounts keep separate news pages and counts on one host", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const batches = "/api/ingestion/publications/batches";
  const observedAt = "2026-09-02";
  const host = "mp.weixin.qq.com";
  const sources = ["校园开源社", "校园龙舟队"].map((name, i) => ({
    id: `wechat-${clientRunId}-${i}`,
    name,
    organizationLevel: " WeCHAT ",
    allowedHosts: [host],
  }));
  const cover = `https://image.example/${clientRunId}.jpg`;
  const hash = createHash("sha256").update(cover).digest("hex");
  const items = sources.map((source, i) => ({
    sourceId: source.id,
    canonicalUrl: `https://${host}/s/${source.id}`,
    sourcePageUrl: `https://${host}/s/${source.id}`,
    publicationType: "news",
    extractionMethod: "wechat-metadata",
    title: ["开源分享会", "冬训日程"][i],
    summary: "活动安排已公布，欢迎参加。",
    observedAt,
    publishedAt: "2022-12-30T12:00:00+08:00",
    revisionHash: String(i + 1).repeat(64),
    ...(i === 1 && { imageSources: { [hash]: cover } }),
  }));
  const data = {
    protocolVersion: "1",
    clientRunId,
    producerVersion: "playwright",
    batchId: randomUUID(),
    observedAt,
    sources,
    items,
  };
  await db.connect();
  try {
    const response = await request.post(batches, { headers, data });
    await expect(response).toBeOK();
    const receipt = await response.json();
    const retry = await request.post(batches, { headers, data });
    expect(await retry.json()).toEqual(receipt);
    const [first, second] = receipt.results;
    const directory = await request.get("/api/publications/sources");
    expect((await directory.json()).groups).toContainEqual(
      expect.objectContaining({
        organizationLevel: "wechat",
        sources: expect.arrayContaining(
          sources.map(({ id, name }) =>
            expect.objectContaining({
              id,
              name,
              publicationCount: 1,
              hosts: [host],
            }),
          ),
        ),
      }),
    );
    const group = await request.get(
      "/api/publications?organizationLevel=wechat&source=" +
        sources.map((s) => s.id).join(","),
    );
    expect(
      (await group.json()).data.map((row: { id: string }) => row.id).sort(),
    ).toEqual([first.publicationId, second.publicationId].sort());
    const secondPage = await request.get(`/news/${second.publicationId}`);
    await expect(secondPage).toBeOK();
    const markup = await secondPage.text();
    expect(markup).toContain(`src="/api/publications/images/${hash}"`);
    expect(markup).not.toContain(cover);

    await page.goto("/news/sources");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "微信公众号" }),
    ).toBeVisible();
    await main.getByRole("link", { name: /校园开源社/ }).click();
    await expect(
      main.getByRole("link", { name: items[0].title, exact: true }),
    ).toBeVisible();
    await expect(main).not.toContainText(items[1].title);
    await main.getByRole("link", { name: items[0].title, exact: true }).click();
    await expect(
      main.getByRole("heading", { name: items[0].title }),
    ).toBeVisible();
    await expect(main).toContainText(items[0].summary);
    await expect(main).toContainText("暂未收录正文");
    await expect(
      main.getByRole("link", { name: "在微信查看原文" }),
    ).toHaveAttribute("href", items[0].canonicalUrl);
    const detail = await request.get(
      `/api/publications/${first.publicationId}`,
    );
    expect(await detail.json()).toMatchObject({
      source: { id: sources[0].id, organizationLevel: "wechat" },
      revision: { bodyMarkdown: null, extractionMethod: "wechat-metadata" },
    });

    const removed = await request.post(batches, {
      headers,
      data: {
        ...data,
        batchId: randomUUID(),
        items: [
          {
            sourceId: items[0].sourceId,
            canonicalUrl: items[0].canonicalUrl,
            observedAt: "2026-09-03",
            tombstone: true,
            revisionHash: "a".repeat(64),
          },
        ],
      },
    });
    await expect(removed).toBeOK();
    expect(
      (await request.get(`/api/publications/${first.publicationId}`)).status(),
    ).toBe(404);
    const remaining = await request.get(
      `/api/publications?organizationLevel=wechat&source=${sources[0].id}`,
    );
    expect((await remaining.json()).data).toEqual([]);
    await expect(
      await request.get(`/api/publications/${second.publicationId}`),
    ).toBeOK();
  } finally {
    try {
      const ids = sources.map((s) => s.id);
      await db.query(
        'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId" = ANY($1::text[]))',
        [ids],
      );
      await db.query(
        'DELETE FROM "PublicationSource" WHERE id = ANY($1::text[])',
        [ids],
      );
      await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId" = $1', [
        clientRunId,
      ]);
      await db.query('DELETE FROM "PublicationImageSource" WHERE id = $1', [
        hash,
      ]);
    } finally {
      await db.end();
    }
  }
});

test("a missing WeChat body can point to one independent campus report", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const batches = "/api/ingestion/publications/batches";
  const sources = [
    {
      id: `wechat-${clientRunId}`,
      name: "校园开源社",
      organizationLevel: "wechat",
      allowedHosts: ["mp.weixin.qq.com"],
    },
    {
      id: `news-${clientRunId}`,
      name: "校内新闻网",
      organizationLevel: "university",
      allowedHosts: ["news.ustc.edu.cn", "news.ustc.edu.cn.example"],
    },
    {
      id: `college-${clientRunId}`,
      name: "示例学院",
      organizationLevel: "college",
      allowedHosts: ["cs.ustc.edu.cn"],
    },
  ];
  const observedAt = "2026-09-02";
  const title = `开源社举办秋季分享会，讨论开源项目协作方式 ${clientRunId}`;
  const summary =
    "第一次参与社区贡献的同学讲述了如何找到适合自己的开源项目，并演示了如何运行测试和提交文档。";
  const extra = "专访原文仅在校内报道中出现。".repeat(20);
  const original = `https://mp.weixin.qq.com/s/${clientRunId}`;
  const wechat = {
    sourceId: sources[0].id,
    canonicalUrl: original,
    sourcePageUrl: original,
    publicationType: "news",
    extractionMethod: "wechat-metadata",
    title,
    summary: `${title} • ${summary}`,
    observedAt,
    publishedAt: "2025-09-10T16:30:00Z", // Sep 11 in Shanghai
    revisionHash: "a".repeat(64),
  };
  const reports = [
    ["news.ustc.edu.cn", "2025-09-04", summary], // seven days
    ["news.ustc.edu.cn", "2025-09-12", summary], // ambiguous until withdrawn
    ["news.ustc.edu.cn", "2025-09-11", summary], // already a same-day sibling
    ["news.ustc.edu.cn", "2025-09-03", summary], // eight days
    ["news.ustc.edu.cn", "2025-09-09", title], // headline alone
    ["news.ustc.edu.cn", "2025-09-09", summary.slice(0, 31)],
    ["news.ustc.edu.cn.example", "2025-09-09", summary],
  ].map(([host, day, lead], index) => ({
    sourceId: sources[1].id,
    canonicalUrl: `https://${host}/${clientRunId}/${index}.htm`,
    publicationType: "news",
    title,
    bodyText: lead.replace("，", "。\n") + extra,
    publishedAt: `${day}T20:00:00+08:00`,
    observedAt,
    revisionHash: String(index).repeat(64),
  }));
  const mirror = {
    ...reports[0],
    sourceId: sources[2].id,
    canonicalUrl: `https://cs.ustc.edu.cn/${clientRunId}/copy.htm`,
    publishedAt: "2025-09-03T16:30:00Z", // Sep 4 in Shanghai
    observedAt: "2026-09-02T12:00:00Z",
    revisionHash: "7".repeat(64),
  };
  // Equal normalized text or an equal 4096-character prefix is insufficient.
  const limit = reports[0].bodyText.padEnd(4096, "文");
  const variants = [
    { bodies: [reports[0].bodyText, `${reports[0].bodyText}！`], link: false },
    { bodies: [limit, `${limit}附记`], link: false },
    { bodies: [`${limit}甲`, `${limit}乙`], link: false },
    { bodies: [limit, limit], link: true },
    { bodies: Array<string>(9).fill(limit), link: false },
  ].map(({ bodies, link }, index) => {
    const variantTitle = `${title} 第${index}场`;
    const url = `${original}-${index}`;
    const sample = {
      ...wechat,
      title: variantTitle,
      canonicalUrl: url,
      sourcePageUrl: url,
    };
    const copies = bodies.map((bodyText, i) => {
      const copy = i === 0 ? reports[0] : mirror;
      return {
        ...copy,
        title: variantTitle,
        canonicalUrl: copy.canonicalUrl.replace(".htm", `-${index}-${i}.htm`),
        bodyText,
      };
    });
    return { sample, copies, link };
  });
  reports.push(mirror);
  const data = {
    protocolVersion: "1",
    clientRunId,
    producerVersion: "playwright",
    batchId: randomUUID(),
    observedAt,
    sources,
    items: [
      wechat,
      ...reports,
      ...variants.flatMap(({ sample, copies }) => [sample, ...copies]),
    ],
  };

  await db.connect();
  try {
    const response = await request.post(batches, { headers, data });
    await expect(response).toBeOK();
    const { results } = await response.json();
    expect(results.map((row: { status: string }) => row.status)).toEqual(
      data.items.map(() => "created"),
    );
    const id = results[0].publicationId;
    const main = page.getByRole("main");
    const related = main.getByRole("link", { name: /校内同题报道/ });
    for (const { sample, copies, link } of variants) {
      const row = results.find(
        (item: { canonicalUrl: string }) =>
          item.canonicalUrl === sample.canonicalUrl,
      );
      await page.goto(`/news/${row.publicationId}`);
      await expect(
        main.getByRole("heading", { name: sample.title }),
      ).toBeVisible();
      if (link) {
        await expect(related).toHaveAttribute("href", copies[0].canonicalUrl);
      } else {
        await expect(related).toHaveCount(0);
      }
    }
    await page.goto(`/news/${id}`);
    await expect(main.getByRole("heading", { name: title })).toBeVisible();
    await expect(related).toHaveCount(0);

    for (const index of [1, 0, 7]) {
      const { sourceId, canonicalUrl } = reports[index];
      const withdrawn = await request.post(batches, {
        headers,
        data: {
          ...data,
          batchId: randomUUID(),
          items: [
            {
              sourceId,
              canonicalUrl,
              observedAt: "2026-09-03",
              tombstone: true,
              revisionHash: "f".repeat(64),
            },
          ],
        },
      });
      await expect(withdrawn).toBeOK();
      const withdrawnId = results[index + 1].publicationId;
      const removed = await request.get(`/api/publications/${withdrawnId}`);
      expect(removed.status()).toBe(404);
      const navigation = await page.reload();
      await expect(
        main.getByRole("link", { name: "在微信查看原文" }),
      ).toHaveAttribute("href", original);
      await expect(main).toContainText("暂未收录正文");
      expect(await navigation?.text()).not.toContain(
        "专访原文仅在校内报道中出现",
      );
      if (index === 1) {
        await expect(related).toHaveAttribute("href", reports[0].canonicalUrl);
        await expect(related).toContainText("校内新闻网");
        await expect(related).toContainText("2025-09-04");
      } else if (index === 0) {
        await expect(related).toHaveAttribute("href", mirror.canonicalUrl);
        await expect(related).toContainText("示例学院");
        await expect(related).toContainText("2025-09-04");
      } else {
        await expect(related).toHaveCount(0);
      }
      const detail = await (
        await request.get(`/api/publications/${id}`)
      ).json();
      expect(detail).not.toHaveProperty("campusReport");
      expect(detail).toMatchObject({
        source: { id: sources[0].id },
        revision: { bodyMarkdown: null, bodyText: null },
        alsoPublishedIn: [{ id: results[3].publicationId }],
      });
    }
  } finally {
    try {
      const ids = sources.map((s) => s.id);
      await db.query(
        'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId" = ANY($1::text[]))',
        [ids],
      );
      await db.query(
        'DELETE FROM "PublicationSource" WHERE id = ANY($1::text[])',
        [ids],
      );
      await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId" = $1', [
        clientRunId,
      ]);
    } finally {
      await db.end();
    }
  }
});
