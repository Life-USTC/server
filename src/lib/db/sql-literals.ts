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

// PostgreSQL needs a known small limit to use the ordered index and hydrate
// only a page in generic plans. Never interpolate an unchecked request value.
export function publicationLimit(value: number, maximum: number) {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new RangeError(`Publication limit must be between 1 and ${maximum}`);
  }
  return Prisma.raw(String(value));
}
