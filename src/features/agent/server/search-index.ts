import { standaloneActivitiesSql } from "@/features/activities/server/activity";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { visibleStatementsSql } from "./items";
import { agentVectorsAvailable, upsertAgentVectors } from "./search-vectors";

// A new index format must clear the corresponding checkpoints on rollout.
export const agentSearchEmbeddingVersion = 1;
export const activitySearchEmbeddingVersion = 2;
const batchSize = 32;
const maxBatches = 8;
const maxRunMs = 45_000;

type EventText = {
  name: string;
  organizer: string | null;
  department: string | null;
  location: string | null;
};
type ItemText = {
  title: string;
  tags: string[];
  locations: string[];
  audiences: string[];
  action: string | null;
};

function publicText(value: string | null, limit: number) {
  const normalized = (value ?? "")
    .normalize("NFKC")
    .replace(/\s+/gu, " ")
    .trim();
  return Array.from(normalized).slice(0, limit).join("");
}

function searchText(fields: string[]) {
  return [...new Set(fields.filter(Boolean))].join("\n");
}

export function eventVectorText(event: EventText) {
  return searchText([
    publicText(event.name, 256),
    publicText(event.organizer, 128),
    publicText(event.department, 128),
    publicText(event.location, 128),
  ]);
}

export function itemVectorText(item: ItemText) {
  return searchText([
    publicText(item.title, 256),
    ...item.tags.slice(0, 10).map((tag) => publicText(tag, 64)),
    ...item.locations.slice(0, 8).map((location) => publicText(location, 64)),
    ...item.audiences.slice(0, 6).map((audience) => publicText(audience, 64)),
    publicText(item.action, 160),
  ]);
}

type EventRow = EventText & { youngId: string };
type ItemRow = ItemText & { revisionId: string; position: number };

// No network calls hold a database transaction. If a source changes or an
// older run finishes after a newer one, leave its checkpoint pending.
async function indexEvents(db: PrismaClient) {
  const rows = await db.$queryRaw<EventRow[]>(Prisma.sql`
    SELECT "youngId", name, organizer, department, location
    FROM "YoungEvent"
    WHERE NOT "sourceMissing" AND "searchEmbeddingVersion" IS NULL
    ORDER BY id
    LIMIT ${batchSize}`);
  if (!rows.length) return { read: 0, indexed: 0 };

  const docs = rows
    .map((row) => ({ id: row.youngId, text: eventVectorText(row) }))
    .filter((doc) => doc.text);
  if (docs.length) await upsertAgentVectors("event", docs);
  const counts = await db.$queryRaw<{ indexed: number }[]>(Prisma.sql`
    WITH checkpoint AS (
      UPDATE "YoungEvent" AS e
      SET "searchEmbeddingVersion" = CASE WHEN
        NOT e."sourceMissing" AND ROW(e.name,e.organizer,e.department,e.location)
          IS NOT DISTINCT FROM ROW(d.name,d.organizer,d.department,d.location)
        THEN ${agentSearchEmbeddingVersion}::smallint ELSE NULL END
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS d(
        "youngId" text, name text, organizer text, department text, location text
      )
      WHERE e."youngId" = d."youngId"
      RETURNING e."searchEmbeddingVersion"
    )
    SELECT count(*)::integer AS indexed FROM checkpoint
    WHERE "searchEmbeddingVersion" IS NOT NULL`);
  return { read: rows.length, indexed: counts[0]?.indexed ?? 0 };
}

async function indexItems(db: PrismaClient) {
  const visible = Prisma.sql`SELECT i.* FROM (${visibleStatementsSql()}) i WHERE i.kind <> 'activity'`;
  const rows = await db.$queryRaw<ItemRow[]>(Prisma.sql`
    SELECT "revisionId", position, title, tags, locations, audiences, action
    FROM (${visible}) AS item
    WHERE "searchEmbeddingVersion" IS NULL
    ORDER BY "revisionId", position
    LIMIT ${batchSize}`);
  if (!rows.length) return { read: 0, indexed: 0 };

  const docs = rows
    .map((row) => ({
      id: `${row.revisionId}:${row.position}`,
      text: itemVectorText(row),
    }))
    .filter((doc) => doc.text);
  if (docs.length) await upsertAgentVectors("item", docs);
  const counts = await db.$queryRaw<{ indexed: number }[]>(Prisma.sql`
    WITH checkpoint AS (
      UPDATE "CampusItem" AS i
      SET "searchEmbeddingVersion" = CASE WHEN
        ROW(i.title,i.tags,i.locations,i.audiences,i.action)
          IS NOT DISTINCT FROM ROW(d.title,d.tags,d.locations,d.audiences,d.action)
        AND EXISTS (
          SELECT 1 FROM (${visible}) AS item
          WHERE item."revisionId" = i."revisionId" AND item.position = i.position
        )
        THEN ${agentSearchEmbeddingVersion}::smallint ELSE NULL END
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS d(
        "revisionId" text, position integer, title text, tags text[],
        locations text[], audiences text[], action text
      )
      WHERE i."revisionId" = d."revisionId" AND i.position = d.position
      RETURNING i."searchEmbeddingVersion"
    )
    SELECT count(*)::integer AS indexed FROM checkpoint
    WHERE "searchEmbeddingVersion" IS NOT NULL`);
  return { read: rows.length, indexed: counts[0]?.indexed ?? 0 };
}

type ActivityRow = ItemRow & { occurrence: string };

async function indexActivities(db: PrismaClient) {
  const visible = standaloneActivitiesSql();
  const rows = await db.$queryRaw<ActivityRow[]>(Prisma.sql`
    SELECT occurrence,"revisionId",position,title,tags,locations,audiences,action
    FROM (${visible}) AS i
    WHERE "searchEmbeddingVersion" IS DISTINCT FROM ${activitySearchEmbeddingVersion}
      AND occurrence ~ '^[A-Za-z0-9_-]{1,64}$'
    ORDER BY "revisionId",position
    LIMIT ${batchSize}`);
  if (!rows.length) return { read: 0, indexed: 0 };
  const docs = rows
    .map((row) => ({ id: row.occurrence, text: itemVectorText(row) }))
    .filter((doc) => doc.text);
  if (docs.length) await upsertAgentVectors("activity", docs);
  const occurrences = rows.map(({ occurrence }) => occurrence);
  const latest = standaloneActivitiesSql(
    Prisma.sql`ci.occurrence=ANY(${occurrences}::text[])`,
  );
  const counts = await db.$queryRaw<{ indexed: number }[]>(Prisma.sql`
    WITH current AS MATERIALIZED (${latest}), checkpoint AS (
      UPDATE "CampusItem" AS i
      SET "searchEmbeddingVersion" = CASE WHEN
        i."revisionId"=c."revisionId" AND i.position=c.position AND
        ROW(i."revisionId",i.position,i.title,i.tags,i.locations,i.audiences,i.action)
          IS NOT DISTINCT FROM ROW(d."revisionId",d.position,d.title,d.tags,d.locations,d.audiences,d.action)
        THEN ${activitySearchEmbeddingVersion}::smallint ELSE NULL END
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS d(
        occurrence text,"revisionId" text,position int,title text,tags text[],locations text[],audiences text[],action text
      ) LEFT JOIN current c USING (occurrence)
      WHERE i.occurrence=d.occurrence AND
        (i."searchEmbeddingVersion"=${activitySearchEmbeddingVersion} OR
          (i."revisionId"=c."revisionId" AND i.position=c.position))
      RETURNING i."searchEmbeddingVersion"
    )
    SELECT count(*)::integer AS indexed FROM checkpoint
    WHERE "searchEmbeddingVersion" IS NOT NULL`);
  return { read: rows.length, indexed: counts[0]?.indexed ?? 0 };
}

async function indexBatches(
  indexBatch: typeof indexEvents,
  db: PrismaClient,
  until: number,
) {
  let indexed = 0;
  for (let batch = 0; batch < maxBatches && Date.now() < until; batch++) {
    const result = await indexBatch(db);
    indexed += result.indexed;
    if (result.read < batchSize || result.indexed === 0) break;
  }
  return indexed;
}

export async function indexAgentSearch(db: PrismaClient) {
  if (!agentVectorsAvailable()) return;
  const until = Date.now() + maxRunMs;
  const results = await Promise.allSettled([
    indexBatches(indexEvents, db, until),
    indexBatches(indexItems, db, until),
    indexBatches(indexActivities, db, until),
  ]);
  const [events, items, activities] = results.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
  return { events, items, activities };
}
