import { Client } from "pg";
import { PUBLICATION_EMBEDDING_BATCH_SIZE } from "../src/features/publications/lib/publication-ingestion-limits";
import { pendingPublicationEmbeddings } from "../src/generated/prisma-node/sql/pendingPublicationEmbeddings";
import { publicationArchiveImages } from "../src/generated/prisma-node/sql/publicationArchiveImages";
import { semesterSectionIndex } from "../src/generated/prisma-node/sql/semesterSectionIndex";

const connectionString = process.env.DATABASE_URL;
if (!connectionString)
  throw new Error("Set DATABASE_URL to a restricted test database");
const fullPages = process.argv.includes("--full-pages");
const maxBlocks = Number(process.env.SQL_MAX_BLOCKS ?? Number.MAX_SAFE_INTEGER);
if (!Number.isSafeInteger(maxBlocks) || maxBlocks < 1)
  throw new Error("Invalid SQL_MAX_BLOCKS");

const db = new Client({ connectionString, connectionTimeoutMillis: 5000 });
await db.connect();
try {
  await db.query("BEGIN READ ONLY");
  await db.query("SET LOCAL statement_timeout = '5s'");
  await db.query("SET LOCAL lock_timeout = '500ms'");
  const {
    rows: [role],
  } = await db.query("SELECT current_user");
  if (role.current_user !== "life_ustc_runtime")
    throw new Error("Expected the application role");
  const {
    rows: [semester],
  } = await db.query(`
    SELECT semester."jwId" FROM "Section" section
    JOIN "Semester" semester ON semester.id = section."semesterId"
    WHERE section."retiredAt" IS NULL LIMIT 1
  `);
  if (!semester)
    throw new Error("Seed the database before checking query plans");
  const archivePage = 32;
  for (const [name, query, limit] of [
    ["semesterSectionIndex", semesterSectionIndex(semester.jwId), null],
    [
      "pendingPublicationEmbeddings",
      pendingPublicationEmbeddings(),
      PUBLICATION_EMBEDDING_BATCH_SIZE,
    ],
    [
      "publicationArchiveImages",
      publicationArchiveImages("", archivePage),
      archivePage,
    ],
  ] as const) {
    // Only generated statements are allowed here. Bind their values separately.
    const { rows } = await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) ${query.sql}`,
      query.values,
    );
    const [report] = rows[0]["QUERY PLAN"];
    const plan = report.Plan;
    const count = plan["Actual Rows"];
    // Root counters already include descendants. Adding them again inflates work.
    const blocks = plan["Shared Hit Blocks"] + plan["Shared Read Blocks"];
    const tempWrites = plan["Temp Written Blocks"];
    console.log({
      name,
      count,
      blocks,
      tempWrites,
      ms: report["Execution Time"],
    });
    if (
      limit === null
        ? count !== 1
        : plan["Node Type"] !== "Limit" ||
          count > limit ||
          (fullPages && count !== limit)
    )
      throw new Error(`${name} violated its result bound`);
    const budget =
      fullPages && limit === null ? Math.min(128, maxBlocks) : maxBlocks;
    if (!Number.isSafeInteger(blocks) || blocks > budget || tempWrites !== 0)
      throw new Error(`${name} exceeded its block budget`);
  }
} finally {
  await db.end();
}
