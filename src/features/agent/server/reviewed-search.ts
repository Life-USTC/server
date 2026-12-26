import {
  publicationQuery,
  topicNames,
} from "@/features/publications/lib/publication-query";
import { publicSearchTerms } from "@/features/search/lib/public-search";
import { Prisma } from "@/generated/prisma/client";
import { SEARCH_TERM_LIMIT } from "@/lib/query-filter-helpers";
import {
  formatShanghaiDate,
  formatShanghaiTimestamp,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import { itemState } from "../lib/timeline";
import { datedQuestion, itemDate } from "./dated-question";
import {
  currentItemsSql,
  type PublicItem,
  visibleStatementsSql,
} from "./items";

// Reuse the same query interpretation for news, global search, the agent
// and the campus timeline. No topic-specific inference is done here.
export function reviewedTerms(query: string) {
  const parsed = publicationQuery(query);
  const groups =
    parsed?.topics.map((topic) => [topic, ...topicNames(topic)]) ?? [];
  const text = parsed?.text ?? query;
  const words = publicSearchTerms(text);
  for (const { word, aliases } of words) groups.push([word, ...aliases]);
  if (!words.length && text) groups.push([text]);
  if (parsed?.award) groups.push([parsed.award]);
  if (
    parsed?.eventName &&
    !groups.some((g) => g.includes(parsed.eventName ?? ""))
  )
    groups.push([parsed.eventName]);
  return groups;
}
function requireTerms(doc: Prisma.Sql, groups: string[][]) {
  if (!groups.length) return Prisma.sql`false`;
  return Prisma.join(
    groups.map(
      (terms) =>
        Prisma.sql`(${Prisma.join(
          terms.map(
            (term) => Prisma.sql`strpos(${doc},${term.toLowerCase()})>0`,
          ),
          " OR ",
        )})`,
    ),
    " AND ",
  );
}

const itemDocument = Prisma.sql`lower(concat_ws(' ',i.title,array_to_string(i.tags,' '),array_to_string(i.locations,' '),array_to_string(i.audiences,' '),i.source,i.action))`;
// Bind time, audience, place and subject to the same item. A summary can
// describe several independent sessions or quote a replaced date.
function datedMatch(query: string, includePrior = true) {
  const dated = datedQuestion(query);
  if (!dated) return;
  const groups = reviewedTerms(dated.topic);
  if (!groups.length || groups.length > SEARCH_TERM_LIMIT) return;
  const match = Prisma.sql`(${requireTerms(itemDocument, groups)} AND ${itemDate(dated)})`;
  // A cancellation may omit the original schedule. Match a still-visible
  // earlier statement, then return the latest status of that occurrence.
  // Upcoming filters must only use the currently scheduled time.
  return includePrior
    ? Prisma.sql`i.occurrence IN (
    SELECT i.occurrence FROM (${visibleStatementsSql()}) i WHERE ${match}
  )`
    : match;
}

export function itemSearch(query: string, includePrior = true) {
  const groups = reviewedTerms(query);
  const literal = requireTerms(
    itemDocument,
    groups.length ? groups : [[query]],
  );
  const dated = datedMatch(query, includePrior);
  return dated ? Prisma.sql`((${literal}) OR ${dated})` : literal;
}
export function openItemSql(now: Date) {
  return Prisma.sql`i.change NOT IN ('cancelled','resolved') AND
 (i."endsAt" > ${now} OR (i."endsAt" IS NULL AND i."startsAt" >= ${startOfShanghaiDay(now)}))`;
}

// One signal per reviewed revision, including withdrawn/cancelled occurrences
// only as history. The outer query enforces visibility and all user filters.
export function reviewedSignals(query: string, now: Date) {
  const terms = reviewedTerms(query);
  const focus = publicationQuery(query)?.focus;
  // Explicit questions about results should not pick up an open application
  // solely because it shares the topic. Preserve normal lexical matching.
  const intent =
    focus === "results"
      ? Prisma.sql`b.intent='report'`
      : focus === "application"
        ? Prisma.sql`(b.intent='opportunity' OR i.kind='deadline')`
        : Prisma.sql`true`;
  const document = Prisma.sql`lower(concat_ws(' ',b.summary,array_to_string(b.tags,' '),i.title,
      array_to_string(i.tags,' '),array_to_string(i.locations,' '),array_to_string(i.audiences,' '),i.action))`;
  const superseded = Prisma.sql`(i.occurrence IN (SELECT occurrence FROM repeated)
    AND (i."revisionId",i.position) NOT IN (SELECT "revisionId",position FROM latest))`;
  const literal = requireTerms(document, terms);
  const dated = datedMatch(query);
  const matches = dated
    ? Prisma.sql`((${literal}) OR (${dated} AND NOT ${superseded}))`
    : literal;
  // Most occurrences have exactly one statement. Only ambiguous ones need
  // the full visibility join and latest-statement sort. Do not partition the
  // candidate set first, as that could accidentally hide a later cancellation.
  return Prisma.sql`
    WITH repeated AS MATERIALIZED (
      SELECT occurrence FROM "CampusItem" GROUP BY occurrence HAVING count(*)>1
    ), latest AS (${currentItemsSql(Prisma.sql`ci.occurrence IN (SELECT occurrence FROM repeated)`)})
    SELECT b."revisionId",true AS hit,max(
      CASE WHEN i.occurrence IS NULL THEN 0
           WHEN ${superseded} THEN -1
           WHEN i.change IN ('cancelled','resolved') THEN 0
           WHEN ${openItemSql(now)} THEN 1
           WHEN i."startsAt" IS NULL AND i."endsAt" IS NULL THEN 0
           ELSE -1 END
    ) AS availability
    FROM "CampusBrief" b LEFT JOIN "CampusItem" i ON i."revisionId"=b."revisionId"
    WHERE ${intent} AND ${matches}
    GROUP BY b."revisionId"`;
}

export async function relatedItems(
  db: Prisma.TransactionClient,
  query: string,
) {
  const rows = await db.$queryRaw<PublicItem[]>`
 SELECT * FROM (${currentItemsSql()}) AS i WHERE ${itemSearch(query)}
 ORDER BY "publishedAt" DESC NULLS LAST,occurrence LIMIT 6`;
  const now = new Date();
  return rows.map((i) => ({
    state: itemState(i, now),
    occurrence: i.occurrence,
    kind: i.kind,
    title: i.title,
    change: i.change,
    locations: i.locations,
    youngId: i.youngId,
    start:
      i.startsAt &&
      (i.startDay
        ? formatShanghaiDate(i.startsAt)
        : formatShanghaiTimestamp(i.startsAt)),
    end:
      i.endsAt &&
      (i.endDay
        ? formatShanghaiDate(new Date(+i.endsAt - 1))
        : formatShanghaiTimestamp(i.endsAt)),
    publicationId: i.publicationId,
    publishedAt: i.publishedAt && formatShanghaiTimestamp(i.publishedAt),
  }));
}
