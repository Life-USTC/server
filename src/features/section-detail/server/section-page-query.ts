import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";

// Measure only the adapter lifetime. Cache hits, JSON parsing and presentation
// must not look like database work or database failures.
export async function querySectionPageRow(
  operation: "catalog.section_core" | "catalog.section_mutable",
  sql: string,
  args: number[],
) {
  const result = await observeDatabaseOperation(operation, () =>
    withRuntimeDatabaseAdapter("app", (adapter) =>
      adapter.queryRaw({
        sql,
        args,
        argTypes: args.map(() => ({ scalarType: "int", arity: "scalar" })),
      }),
    ),
  );
  return result.rows[0];
}
