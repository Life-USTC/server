import { semesterSectionIndex } from "@/generated/prisma/sql/semesterSectionIndex";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { typedStatement } from "@/lib/db/typed-statement";
import { getCanonicalOrigin } from "@/lib/site-url";
import { cachedCatalogRuntimeData } from "./catalog-runtime-cache";

export function getSemesterSectionIndex(semesterJwId: number) {
  return cachedCatalogRuntimeData(
    "catalog:semester-section-index",
    String(semesterJwId),
    getCanonicalOrigin(),
    () => readSectionIndex(semesterJwId),
    { shouldCacheResult: (index) => index !== null },
  );
}

function readSectionIndex(semesterJwId: number) {
  return withRuntimeDatabaseAdapter("app", async (db) => {
    // Read one snapshot. An existing semester with no active sections yields
    // one row containing [], while an unknown semester yields no row.
    const result = await db.queryRaw(
      typedStatement(semesterSectionIndex(semesterJwId), [
        { scalarType: "int", arity: "scalar" },
      ]),
    );
    const row = result.rows[0];
    if (!row) return null;
    const [json] = row;
    if (typeof json !== "string")
      throw new Error("Invalid semester section index row");
    const sections: unknown = JSON.parse(json);
    if (!Array.isArray(sections))
      throw new Error("Invalid semester section index payload");
    return { semesterJwId, sections };
  });
}
