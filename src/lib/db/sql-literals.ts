import { Prisma } from "@/generated/prisma/client";

// Only for the two fixed model projections, built once at module initialization.
// Keep their TypeScript field lists and SQL column order in sync.
export function projectionColumns(
  alias: "cr" | "event",
  columns: readonly string[],
) {
  if ((alias !== "cr" && alias !== "event") || !columns.length) {
    throw new TypeError("Invalid projection");
  }
  return Prisma.join(
    columns.map((column) => {
      if (
        typeof column !== "string" ||
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(column)
      ) {
        throw new TypeError("Invalid column name");
      }
      return Prisma.raw(`${alias}."${column}"`);
    }),
  );
}
