import { noticeTopics } from "@/features/publications/lib/notice-topics";
import {
  normalizedTagSql,
  publicPublicationSqlPredicates,
  tagTopicSql,
} from "@/features/publications/server/publication-public-visibility";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import {
  NOTICE_KEYWORD_LIMIT,
  noticeKeywordInput,
} from "@/lib/api/schemas/notice-keywords";
import { withUserDbContext } from "@/lib/db/prisma";
import { visibleWatchNotices } from "./campus-watches";
import { ReminderError } from "./reminder-settings";

export function listNoticeKeywords(userId: string) {
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.userNoticeKeyword.findMany({
      where: { userId },
      select: { keyword: true },
      orderBy: [{ createdAt: "asc" }, { keyword: "asc" }],
    });
    return { keywords: rows.map((row) => row.keyword) };
  });
}

export function setNoticeKeyword(userId: string, input: unknown) {
  const parsed = noticeKeywordInput.safeParse(input);
  if (!parsed.success) throw new ReminderError(400, "Invalid notice keyword");
  const { keyword, subscribed } = parsed.data;
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    if (subscribed) {
      const existing = await tx.userNoticeKeyword.findMany({
        where: { userId },
        select: { keyword: true },
      });
      // A retry must keep the original start time, including at the limit.
      if (!existing.some((row) => row.keyword === keyword)) {
        if (existing.length >= NOTICE_KEYWORD_LIMIT)
          throw new ReminderError(400, "Too many notice keywords");
        await tx.userNoticeKeyword.create({ data: { userId, keyword } });
      }
    } else {
      await tx.userNoticeKeyword.deleteMany({ where: { userId, keyword } });
    }
    return { keyword, subscribed };
  });
}

// Read current publications in the reader's own transaction. This keeps
// withdrawals, edits, eligibility, unread totals and read access together.
// The published date is often only a Shanghai day. The server insertion time
// separately excludes everything already present when the reader subscribed.
// Separate indexed topic matches, literal phrases and approved tags. Combine
// them before joining publications so an approved tag and an analysis match
// for the same term behave like one hit.
export function visibleKeywordNotices(userId: string, now: Date) {
  const { publication, revision } = publicPublicationSqlPredicates({
    type: "notice",
  });
  return Prisma.sql`
    WITH terms AS MATERIALIZED (
      SELECT keyword, "createdAt", keyword = ANY(${[...noticeTopics]}::text[]) AS topic,
        date_trunc('day',"createdAt"+interval '8 hours')-interval '8 hours' AS since
      FROM "UserNoticeKeyword" WHERE "userId"=${userId}
    ), recent AS NOT MATERIALIZED (
      SELECT p.* FROM "Publication" p
      WHERE EXISTS (SELECT 1 FROM terms)
        AND ${publication}
        AND p."createdAt"<=${now} AND p."publishedAt"<=${now}
        AND p."publishedAt">${now}::timestamp-interval '30 days'
    ), approved AS MATERIALIZED (
      SELECT b."revisionId", b.tags, j.live AS "briefLive"
      FROM "CampusBrief" b JOIN "PublicationAgentJob" j USING ("revisionId",version)
      JOIN recent p ON p."currentRevisionId"=b."revisionId"
      WHERE b."approvedAt"<=${now}
        AND p."createdAt">(SELECT min("createdAt") FROM terms)
        AND p."publishedAt">=(SELECT min(since) FROM terms)
    ), tagged AS (
      -- A published item remains eligible when only its brief is withdrawn.
      SELECT "revisionId", unnest(tags) AS tag FROM approved WHERE "briefLive"
      UNION ALL
      SELECT ci."revisionId", unnest(ci.tags)
      FROM approved JOIN "CampusItem" ci USING ("revisionId") WHERE ci.live
    ), normalized AS MATERIALIZED (
      -- Normalize each live tag once across all publications and subscriptions.
      SELECT ${normalizedTagSql} AS term, array_agg("revisionId") AS ids
      FROM tagged GROUP BY tag
    ), hits AS (
      SELECT a."revisionId", k.keyword, k."createdAt", k.since
      FROM terms k
      JOIN "PublicationAnalysis" a ON a.topics @> ARRAY[k.keyword]
      WHERE k.topic
      UNION
      SELECT a."revisionId", k.keyword, k."createdAt", k.since
      FROM recent p
      JOIN "PublicationAnalysis" a ON a."revisionId"=p."currentRevisionId"
      JOIN terms k ON NOT k.topic AND p."createdAt">k."createdAt" AND p."publishedAt">=k.since
        AND strpos(a."keywordText",k.keyword)>0
      UNION
      SELECT unnest(v.ids) AS "revisionId", k.keyword, k."createdAt", k.since
      FROM normalized v
      CROSS JOIN LATERAL (VALUES (v.term), ${tagTopicSql}) AS names(word)
      JOIN terms k ON k.keyword=names.word
    ), matched AS (
      SELECT p.id, p.title, s.name, p."createdAt", p."publishedAt",
        p."normalizedTitle", p."publishedDateShanghai", s."organizationLevel"='university' AS preferred,
        k.keyword
      FROM hits k
      JOIN "PublicationRevision" cr ON cr.id=k."revisionId"
      JOIN recent p ON cr.id=p."currentRevisionId"
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE p."createdAt">k."createdAt" AND p."publishedAt">=k.since
        AND ${revision}
        AND NOT EXISTS (
          SELECT 1 FROM "Publication" earlier
          WHERE earlier."normalizedTitle"=p."normalizedTitle"
            AND earlier."publishedDateShanghai"=p."publishedDateShanghai"
            AND earlier."createdAt"<=k."createdAt" AND earlier."publicationType"='notice'
        )
    ), grouped AS (
      SELECT DISTINCT ON ("normalizedTitle","publishedDateShanghai")
        encode(sha256(convert_to(to_char("publishedDateShanghai",'YYYY-MM-DD') || ':' || "normalizedTitle",'UTF8')),'hex') AS key,
        id, title, name, "publishedAt", min("createdAt") OVER copies AS "createdAt",
        array_agg(keyword) OVER copies AS keywords
      FROM matched
      WINDOW copies AS (PARTITION BY "normalizedTitle","publishedDateShanghai")
      ORDER BY "normalizedTitle","publishedDateShanghai",preferred DESC,"createdAt",id
    )
    SELECT g.*, r."readAt" FROM grouped g
    LEFT JOIN "UserNoticeRead" r ON r."userId"=${userId} AND r."groupKey"=g.key
  `;
}

export function keywordFeedSql(userId: string, now: Date, unread: boolean) {
  return Prisma.sql`
    UNION ALL
    SELECT 'notice:'||n.key,'keyword_notice',n.title,
      n.name||' · 匹配关键词「'||matches.words||'」', n.name||' · Matched “'||matches.words||'”',
      '/notices/'||n.id, NULL,NULL,n.id,NULL,NULL,NULL,NULL,NULL,
      n."createdAt",n."readAt",n."publishedAt"+interval '30 days',NULL
    FROM (${visibleKeywordNotices(userId, now)}) n
    CROSS JOIN LATERAL (
      SELECT string_agg(DISTINCT word,'、' ORDER BY word) AS words FROM unnest(n.keywords) word
    ) matches
    ${unread ? Prisma.sql`WHERE n."readAt" IS NULL` : Prisma.empty}
  `;
}

export async function readSubscriptionNotice(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
  now: Date,
) {
  const watch = id.startsWith("watch:");
  const notices = watch
    ? visibleWatchNotices(userId, now)
    : visibleKeywordNotices(userId, now);
  const [result] = await tx.$queryRaw<{ success: boolean }[]>`
    WITH visible AS MATERIALIZED (
      SELECT key, "readAt" FROM (${notices}) n WHERE key=${id.slice(id.indexOf(":") + 1)}
    ), expired AS (
      DELETE FROM "UserNoticeRead" WHERE "userId"=${userId}
        AND "readAt"<=${now}::timestamp-interval '30 days'
    ), mark AS (
      INSERT INTO "UserNoticeRead" ("userId","groupKey","readAt")
      SELECT ${userId},key,${now} FROM visible WHERE "readAt" IS NULL
      ON CONFLICT DO NOTHING
    )
    SELECT EXISTS (SELECT 1 FROM visible) AS success
  `;
  return { id, success: result.success };
}
