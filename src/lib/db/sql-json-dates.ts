// PostgreSQL JSON serialization returns date and timestamp fields as strings.
export type DbDateFields<Row, Keys extends keyof Row> = Omit<Row, Keys> & {
  [Key in Keys]: null extends Row[Key] ? string | null : string;
};

// Prisma's UTC timestamp columns have no time zone in PostgreSQL JSON.
// Mark the instant explicitly so decoding never depends on the host zone.
export function utcTimestamp(value: string): Date;
export function utcTimestamp(value: string | null): Date | null;
export function utcTimestamp(value: string | null) {
  return value === null ? null : new Date(`${value}Z`);
}
