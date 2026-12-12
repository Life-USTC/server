import type { Semester } from "@/generated/prisma/client";
import { createPrismaAdapter } from "@/lib/db/prisma-adapter";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { getCloudflareSemesterReadConnectionString } from "@/lib/ports/runtime";
import { listSemesters } from "./academic-metadata-read-model";

type CachedSemester = Omit<Semester, "startDate" | "endDate"> & {
  startDate: string | null;
  endDate: string | null;
};

/** Public GraphQL and MCP can reuse one complete page for up to five seconds. */
export async function listProtocolSemesters(input: {
  page: number;
  pageSize?: number;
}) {
  const connectionString = getCloudflareSemesterReadConnectionString();
  if (!connectionString) return listSemesters(input);

  const { page, pageSize, skip } = normalizePagination(input);
  const adapter = await createPrismaAdapter(connectionString).connect();
  try {
    // Cache rows and total as one statement, including an empty window.
    const result = await adapter.queryRaw({
      sql: `WITH page AS MATERIALIZED (
        SELECT id, "jwId", "nameCn", code, "startDate", "endDate"
        FROM "Semester" ORDER BY "startDate" DESC NULLS LAST, "jwId" DESC
        LIMIT $1 OFFSET $2
      )
      SELECT COALESCE(jsonb_agg(to_jsonb(page) ORDER BY "startDate" DESC NULLS LAST, "jwId" DESC), '[]'::jsonb)::text,
        (SELECT count(*)::int FROM "Semester")
      FROM page`,
      args: [pageSize, skip],
      argTypes: [
        { scalarType: "int", arity: "scalar" },
        { scalarType: "int", arity: "scalar" },
      ],
    });
    const [json, total] = result.rows[0] as [string, number];
    const rows = JSON.parse(json) as CachedSemester[];
    const data = rows.map(({ startDate, endDate, ...semester }) => ({
      ...semester,
      startDate: startDate === null ? null : new Date(startDate),
      endDate: endDate === null ? null : new Date(endDate),
    }));
    return buildPaginatedResponse(data, page, pageSize, total);
  } finally {
    await adapter.dispose();
  }
}
