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
      main.getByRole("link", { name: items[0].title }),
    ).toBeVisible();
    await expect(main).not.toContainText(items[1].title);
    await main.getByRole("link", { name: items[0].title }).click();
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
