import type { RuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";

// Project the fixed SQL rows through the driver without loading the ORM compiler.
export async function querySectionPageRows<Row>(
  adapter: RuntimeDatabaseAdapter,
  sql: string,
  args: number[],
): Promise<Row[]> {
  const result = await adapter.queryRaw({
    sql: `SELECT row_to_json(projected) FROM (${sql}) projected`,
    args,
    argTypes: args.map(() => ({
      scalarType: "int",
      arity: "scalar",
    })),
  });
  return result.rows.map(([row]) => JSON.parse(row as string) as Row);
}
