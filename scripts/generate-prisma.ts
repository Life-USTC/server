import { syncTypedSql } from "./typed-sql";

// Prisma 7.10 treats partial unique indexes as unconditional keys in lookups
// and ON CONFLICT. Only the clients need this projection. Migrations and
// drift checks always use the full schema.
const schema = await Bun.file("prisma/schema.prisma").text();
const client = schema
  .split("\n")
  .filter((line) => {
    const [definition] = line.split("//", 1);
    if (!/@unique\(.*\bwhere\s*:/.test(definition)) return true;
    if (!definition.trimStart().startsWith("@@unique(")) {
      throw new Error(
        "Declare partial unique indexes with @@unique on one line.",
      );
    }
    return false;
  })
  .join("\n");

// Keep the same directory depth for the generators' relative output paths.
const path = `.svelte-kit/client-${process.pid}.prisma`;
await Bun.write(path, client);
const refresh = process.argv.includes("--sql");
const check = process.argv.includes("--check-sql");
try {
  await Bun.$`prisma7 generate --schema ${path} ${refresh || check ? ["--sql"] : []}`;
} finally {
  await Bun.file(path).delete();
}

await syncTypedSql(schema, refresh ? "generate" : check ? "check" : "offline");
