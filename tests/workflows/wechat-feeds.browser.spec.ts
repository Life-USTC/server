import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("a reader can discover, import and revalidate separate WeChat archive channels", async ({
  page,
  request,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = `wechat-${randomUUID()}`;
  const empty = `${id}-empty`;
  const hidden = [`${id}-disabled`, `${id}-discovery`, `${id}-office`];
  const ids = [id, empty, ...hidden];
  const name = '校园 "A & B" <文学社>';
  const original = "https://mp.weixin.qq.com/s?mid=23456&idx=1";
  const channelPath = `/news/sources/${id}/feed.xml`;
  const opmlPath = "/news/sources/wechat.opml";
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "PublicationSource"
         (id, name, "organizationLevel", "allowedHosts", aliases, enabled, "discoveryOnly", "updatedAt")
       SELECT key, CASE WHEN key = $2 THEN $3 ELSE key END,
              (CASE WHEN key = $4 THEN 'office' ELSE 'wechat' END)::"PublicationSourceOrganizationLevel",
              ARRAY['mp.weixin.qq.com'], ARRAY['private-alias'], key <> $5, key = $6, now()
       FROM unnest($1::text[]) AS key`,
      [ids, id, name, hidden[2], hidden[0], hidden[1]],
    );
    await db.query(
      `INSERT INTO "Publication"
         (id, "sourceId", "canonicalUrl", title, "publishedAt", "publicationType", "updatedAt")
       VALUES ($1, $2, $3, '春 & 夏', '2025-03-01', 'news', now()),
              ($4, $2, 'https://mp.weixin.qq.com/s/undated', '无日期', NULL, 'notice', now()),
              ($5, $2, 'https://mp.weixin.qq.com/s/other', '未公开', now(), 'news', now())`,
      [`${id}-first`, id, original, `${id}-second`, `${id}-third`],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
         (id, "publicationId", title, "publishedAt", "revisionHash", "observedAt", "publicationType",
          author, category, summary, "bodyText")
       SELECT id, id, title, "publishedAt", repeat('a',64), now(),
              CASE WHEN title='未公开' THEN 'other' ELSE "publicationType" END,
              'A & B', CASE WHEN "publishedAt" IS NOT NULL THEN '专栏 · 日期取自历史订阅' END,
              '第 <一> 期 & 更多', 'private-body'
       FROM "Publication" WHERE "sourceId"=$1`,
      [id],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId"=id WHERE "sourceId"=$1',
      [id],
    );

    await page.goto("/news/sources");
    await expect(
      page.locator('head link[rel="alternate"][type="text/x-opml"]'),
    ).toHaveAttribute("href", opmlPath);
    const opml = await request.get(opmlPath);
    await expect(opml).toBeOK();
    expect(opml.headers()["content-type"]).toContain("text/x-opml");
    const outlines = await page.evaluate(
      (body) => {
        const doc = new DOMParser().parseFromString(body, "application/xml");
        return Array.from(
          doc.querySelectorAll('opml[version="2.0"] outline[type="rss"]'),
          (outline) => ({
            name: outline.getAttribute("text"),
            url: outline.getAttribute("xmlUrl"),
            page: outline.getAttribute("htmlUrl"),
          }),
        );
      },
      await opml.text(),
    );
    expect(outlines.filter((r) => r.url?.includes(id))).toEqual(
      expect.arrayContaining([
        {
          name,
          url: baseURL + channelPath,
          page: `${baseURL}/news?source=${id}`,
        },
        {
          name: empty,
          url: `${baseURL}/news/sources/${empty}/feed.xml`,
          page: `${baseURL}/news?source=${empty}`,
        },
      ]),
    );
    expect(outlines.filter((r) => r.url?.includes(id))).toHaveLength(2);
    for (const excluded of [...hidden, `${id}-unknown`]) {
      const response = await request.get(`/news/sources/${excluded}/feed.xml`);
      expect(response.status()).toBe(404);
      expect(response.headers()["cache-control"]).toContain("no-store");
    }
    const blank = await request.get(`/news/sources/${empty}/feed.xml`);
    await expect(blank).toBeOK();
    expect(await blank.text()).not.toContain("<item>");

    await page.goto(`/news?source=${id}`);
    await expect(
      page.locator('head link[type="application/rss+xml"]'),
    ).toHaveAttribute("href", channelPath);
    const feed = await request.get(channelPath);
    await expect(feed).toBeOK();
    expect(feed.headers()["content-type"]).toContain("application/rss+xml");
    expect(feed.headers()["cache-control"]).toContain("s-maxage=120");
    expect(feed.headers()["set-cookie"]).toBeUndefined();
    const body = await feed.text();
    expect(body).not.toMatch(/private-alias|private-body|未公开/);
    const data = await page.evaluate((text) => {
      const doc = new DOMParser().parseFromString(text, "application/xml");
      const items = [
        ...doc.querySelectorAll('rss[version="2.0"] channel > item'),
      ];
      const first = items[0];
      return {
        name: doc.querySelector("channel > title")?.textContent,
        count: items.length,
        title: first.querySelector("title")?.textContent,
        url: first.querySelector("link")?.textContent,
        guid: first.querySelector("guid")?.textContent,
        author: first.getElementsByTagName("dc:creator")[0]?.textContent,
        origin: first.getElementsByTagName("wechat:timeSource")[0]?.textContent,
        summary: first.querySelector("description")?.textContent,
        date: first.querySelector("pubDate")?.textContent,
        undated: !items[1].querySelector("pubDate"),
      };
    }, body);
    expect(data).toEqual({
      name,
      count: 2,
      title: "春 & 夏",
      url: original,
      guid: `${baseURL}/news/${id}-first`,
      author: "A & B",
      origin: "wechat-feeds",
      summary: "日期取自历史订阅 · 第 &lt;一&gt; 期 &amp; 更多",
      date: "Sat, 01 Mar 2025 00:00:00 GMT",
      undated: true,
    });
    const etag = feed.headers().etag;
    expect(etag).toBeTruthy();
    const headers = { "If-None-Match": `W/${etag}` };
    const unchanged = await request.get(channelPath, { headers });
    expect(unchanged.status()).toBe(304);
    expect(await unchanged.text()).toBe("");
    await db.query(
      'UPDATE "PublicationRevision" SET "isTombstone"=true WHERE id=$1',
      [`${id}-first`],
    );
    const changed = await request.get(channelPath, { headers });
    await expect(changed).toBeOK();
    expect(changed.headers().etag).not.toBe(etag);
    expect(await changed.text()).not.toContain(data.guid);
    expect(await changed.text()).toContain("无日期");
    await db.query(
      `INSERT INTO "Publication"
         (id, "sourceId", "canonicalUrl", title, "publishedAt", "publicationType", "updatedAt")
       SELECT $1 || '-post-' || n, $1, 'https://mp.weixin.qq.com/s/post-' || n, '活动 ' || n,
              DATE '2025-04-01' + n, 'news', now()
       FROM generate_series(1,22) n`,
      [id],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
         (id, "publicationId", title, "publishedAt", "revisionHash", "observedAt", "publicationType")
       SELECT id, id, title, "publishedAt", repeat('b',64), now(), 'news'
       FROM "Publication" WHERE "sourceId" = $1 AND "currentRevisionId" IS NULL`,
      [id],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId"=id WHERE "sourceId"=$1 AND "currentRevisionId" IS NULL',
      [id],
    );
    const latest = await request.get(channelPath, { headers });
    await expect(latest).toBeOK();
    const titles = await page.evaluate(
      (text) => {
        const doc = new DOMParser().parseFromString(text, "application/xml");
        return Array.from(
          doc.querySelectorAll("item > title"),
          (t) => t.textContent,
        );
      },
      await latest.text(),
    );
    expect(titles).toEqual(
      Array.from({ length: 20 }, (_, i) => `活动 ${22 - i}`),
    );
    await db.query('UPDATE "PublicationSource" SET enabled=false WHERE id=$1', [
      id,
    ]);
    expect((await request.get(channelPath, { headers })).status()).toBe(404);
    const updated = await request.get(opmlPath, {
      headers: { "If-None-Match": opml.headers().etag },
    });
    await expect(updated).toBeOK();
    expect(await updated.text()).not.toContain(channelPath);
  } finally {
    try {
      await db.query(
        'DELETE FROM "PublicationSource" WHERE id=ANY($1::text[])',
        [ids],
      );
    } finally {
      await db.end();
    }
  }
});
