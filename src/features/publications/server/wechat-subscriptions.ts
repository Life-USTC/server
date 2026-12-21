import { publicationSourceIdSchema } from "@/features/publications/lib/publication-read-request-schemas";
import { sha256Base64Url } from "@/lib/crypto/web-crypto";
import { prisma } from "@/lib/db/prisma";
import { getPublicOrigin } from "@/lib/site-url";
import { requestMatchesEtag } from "@/lib/storage/r2-revalidation";
import {
  PUBLICATION_READ_CACHE_HEADERS,
  publicPublicationSqlPredicates,
} from "./publication-public-read-service";
import { listPublicationSourceOptions } from "./publication-source-directory-service";
import { publicationListSummary } from "./publication-summary";

const XML = '<?xml version="1.0" encoding="UTF-8"?>';
const LIMIT = 20;
const SNAPSHOT = "日期取自历史订阅";

function xml(text: string) {
  // XML 1.0 excludes most control characters and lone surrogates.
  return text
    .replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function urls(origin: string, id: string) {
  const key = encodeURIComponent(id);
  return {
    feed: `${origin}/news/sources/${key}/feed.xml`,
    page: `${origin}/news?source=${key}`,
  };
}

async function subscriptionResponse(
  request: Request,
  contentType: string,
  body: string,
) {
  const etag = `"sha256-${await sha256Base64Url(body)}"`;
  const headers = {
    ...PUBLICATION_READ_CACHE_HEADERS,
    "Content-Type": `${contentType}; charset=utf-8`,
    "X-Content-Type-Options": "nosniff",
    ETag: etag,
  };
  if (requestMatchesEtag(request, etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { headers });
}

export async function wechatSubscriptionList(request: Request) {
  const origin = getPublicOrigin();
  const sources = await listPublicationSourceOptions();
  const channels = sources.filter((s) => s.organizationLevel === "wechat");
  const outlines = channels.map(({ id, name }) => {
    const { feed, page } = urls(origin, id);
    const label = xml(name);
    return `<outline type="rss" text="${label}" title="${label}" xmlUrl="${xml(feed)}" htmlUrl="${xml(page)}"/>`;
  });
  const body = `${XML}
<opml version="2.0">
<head><title>Life@USTC · 微信公众号归档</title></head>
<body>${outlines.join("\n")}</body>
</opml>`;
  const response = await subscriptionResponse(request, "text/x-opml", body);
  response.headers.set(
    "Content-Disposition",
    'attachment; filename="life-ustc-wechat.opml"',
  );
  return response;
}

type FeedRow = {
  name: string;
  id: string | null;
  canonicalUrl: string | null;
  title: string | null;
  publishedAt: Date | null;
  author: string | null;
  summary: string | null;
  category: string | null;
};

function item(origin: string, sourceId: string, row: FeedRow) {
  if (!row.id || !row.canonicalUrl) return "";
  const detail = `${origin}/news/${encodeURIComponent(row.id)}`;
  const title = row.title?.trim() || row.canonicalUrl;
  const summary = publicationListSummary(sourceId, title, row.summary);
  const snapshot = row.category?.endsWith(` · ${SNAPSHOT}`);
  // Readers interpret RSS descriptions as HTML after parsing the XML.
  const description = [snapshot ? SNAPSHOT : "", summary]
    .filter(Boolean)
    .join(" · ");
  return [
    "<item>",
    `<title>${xml(title)}</title>`,
    `<link>${xml(row.canonicalUrl)}</link>`,
    `<guid isPermaLink="true">${xml(detail)}</guid>`,
    description && `<description>${xml(xml(description))}</description>`,
    row.author && `<dc:creator>${xml(row.author)}</dc:creator>`,
    row.category && `<category>${xml(row.category)}</category>`,
    row.publishedAt && `<pubDate>${row.publishedAt.toUTCString()}</pubDate>`,
    snapshot &&
      row.publishedAt &&
      "<wechat:timeSource>wechat-feeds</wechat:timeSource>",
    "</item>",
  ]
    .filter(Boolean)
    .join("\n");
}

function missingChannel() {
  return new Response(null, {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function wechatSubscriptionFeed(
  request: Request,
  sourceId: string,
) {
  const parsed = publicationSourceIdSchema.safeParse(sourceId);
  if (!parsed.success || parsed.data !== sourceId) return missingChannel();
  const { publication, revision } = publicPublicationSqlPredicates();
  // The left join keeps an empty channel distinct from an unavailable one.
  const rows = await prisma.$queryRaw<FeedRow[]>`
    SELECT s.name, articles.id, articles."canonicalUrl", articles.title,
           articles.summary, articles.author, articles.category, articles."publishedAt"
    FROM "PublicationSource" s
    LEFT JOIN LATERAL (
      SELECT p.id, p."canonicalUrl", cr.title, cr.summary, cr.author,
             cr.category, cr."publishedAt", p."publishedAt" AS listed, p."lastSeenAt"
      FROM "Publication" p
      JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
      WHERE p."sourceId" = s.id AND ${publication} AND ${revision}
      ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id
      LIMIT ${LIMIT}
    ) articles ON true
    WHERE s.id = ${sourceId} AND s."organizationLevel" = 'wechat'
      AND s.enabled AND NOT s."discoveryOnly"
    ORDER BY articles.listed DESC NULLS LAST, articles."lastSeenAt" DESC, articles.id
  `;
  if (!rows.length) return missingChannel();
  const origin = getPublicOrigin();
  const { feed, page } = urls(origin, sourceId);
  const body = `${XML}
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:wechat="https://github.com/Life-USTC/crawler/wechat">
<channel>
<title>${xml(rows[0].name)}</title>
<link>${xml(page)}</link>
<atom:link href="${xml(feed)}" rel="self" type="application/rss+xml"/>
<description>Life@USTC 微信公众号归档。按日期展示已收录的前 ${LIMIT} 篇，可能缺少历史文章和新推送。</description>
<language>zh-CN</language>
${rows.map((row) => item(origin, sourceId, row)).join("\n")}
</channel>
</rss>`;
  return subscriptionResponse(request, "application/rss+xml", body);
}
