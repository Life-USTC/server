import { CryptoHasher } from "bun";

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
  await Bun.$`prisma generate --schema ${path} ${refresh || check ? ["--sql"] : []}`;
} finally {
  await Bun.file(path).delete();
}

// TypedSQL introspection needs PostgreSQL. Keep one copy of Prisma's emitted
// modules so prepare and Worker builds still run without database credentials.
// The two generators differ only in the runtime import. Verify that in CI.
const snapshot = "prisma/typed-sql";
const edge = "src/generated/prisma/sql";
const node = "src/generated/prisma-node/sql";
const names = new Set(
  Array.from(new Bun.Glob("*.sql").scanSync("prisma/sql"), (file) =>
    file.replace(/\.sql$/, ".ts"),
  ),
);
const normalize = (text: string) => `${text.trim().replaceAll(/ +$/gm, "")}\n`;
for (const name of names) {
  const cached = Bun.file(`${snapshot}/${name}`);
  const worker = Bun.file(`${edge}/${name}`);
  const tool = Bun.file(`${node}/${name}`);
  const source = Bun.file(`prisma/sql/${name.replace(/\.ts$/, ".sql")}`);
  const hash = new CryptoHasher("sha256")
    .update(await source.text())
    .digest("hex");
  const header = `// SQL source SHA-256 ${hash}\n`;
  const code =
    refresh || check ? normalize(await worker.text()) : await cached.text();
  if (!refresh && !check && !code.startsWith(header))
    throw new Error(`Stale ${name}. Run bun run sql:generate`);
  const nodeCode = code.replace(
    'from "@prisma/client/runtime/wasm-compiler-edge"',
    'from "@prisma/client/runtime/client"',
  );
  if (refresh || check) {
    if (nodeCode !== normalize(await tool.text()))
      throw new Error(`TypedSQL runtimes disagree for ${name}`);
    if (refresh) await Bun.write(cached, header + code);
    else if (
      !(await cached.exists()) ||
      header + code !== (await cached.text())
    )
      throw new Error(`Stale ${name}. Run bun run sql:generate`);
  } else {
    await Bun.write(worker, code);
    await Bun.write(tool, nodeCode);
  }
}
for (const file of new Bun.Glob("*.ts").scanSync(snapshot)) {
  if (!names.has(file))
    throw new Error(`Remove obsolete TypedSQL snapshot ${snapshot}/${file}`);
}
