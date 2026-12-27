import { expect, test } from "bun:test";
import { checkSql } from "./check-sql";

test("bound values, static syntax and unrelated raw data pass", () => {
  for (const code of [
    `db.$queryRaw<Row[]>\`SELECT \${input}\``,
    `db.$executeRaw(Prisma.sql\`DELETE FROM t WHERE id = \${id}\`)`,
    'db.$queryRaw(Prisma.join(parts, " AND "))',
    'adapter.queryRaw({sql:"SELECT $1", args:[input],argTypes:types})',
    'client.query("SELECT $1", [value])',
    'typeof db.$queryRaw === "function"',
    "const [key,raw]=entries; $state.raw(data); String.raw`x`; result.raw",

    "// Prisma.raw(text)",
  ])
    expect(checkSql("src/example.ts", code)).toEqual([]);
});

test("allow only the adapter's Vectorize query with its numeric vector", () => {
  const path = "src/lib/adapters/cloudflare-vectors.ts";
  const code = "bindings.index.query(vector, options)";
  expect(checkSql(path, code)).toEqual([]);
  expect(checkSql(path, code.replace("vector", "sql"))).toHaveLength(1);
  expect(checkSql(path, code.replace("bindings.index", "db"))).toHaveLength(1);
  expect(checkSql("src/example.ts", code)).toHaveLength(1);
});

test("unreviewed SQL syntax fails even with aliases or bracket access", () => {
  for (const code of [
    "db.$queryRawUnsafe(input)",
    "db.$queryRawTyped(build(input))",
    "runtime.makeTypedQueryFactory(input)",
    'const run = runtime["makeTypedQueryFactory"]',
    'const run = db["$executeRawUnsafe"]',
    "const {$queryRawUnsafe: run}=db",
    `db.$queryRaw(\`SELECT \${input}\`)`,
    'db.$executeRaw("DELETE " + input)',
    "Prisma.raw(input)",
    'const build=Prisma["raw"]',
    "const {raw: build}=Prisma",
    'import {Prisma as P} from "client"',
    "const {join} = Prisma",
    "const {queryRaw} = adapter",
    "db.$queryRaw(String.raw`SELECT 1`)",
    "Prisma.sql(parts)",
    "new Prisma.Sql(parts,[])",
    "Prisma.join(parts, user)",
    'Prisma.join(parts,",",prefix)',
    "connection.query(sql, args)",
    `adapter.queryRaw({sql:\`SELECT \${input}\`,args:[]})`,
    'adapter.executeRaw({sql:"SELECT 1",...other})',
  ])
    expect(checkSql("src/example.ts", code).length).toBeGreaterThan(0);
});

test("exceptions are local to the reviewed helper and expression", () => {
  const path = "src/lib/db/sql-literals.ts";
  const code = `function projectionColumns(){return Prisma.raw(\`\${alias}."\${column}"\`)}`;
  expect(checkSql(path, code)).toEqual([]);
  for (const other of [
    code.replace("projectionColumns", "other"),
    code.replace("column", "input"),
  ])
    expect(checkSql(path, other)).toHaveLength(1);
  expect(
    checkSql("src/example.svelte", "<script>Prisma.raw(input)</script>"),
  ).toHaveLength(1);
});

test("only the reviewed limit may emit a literal", () => {
  const path = "src/lib/db/sql-literals.ts";
  const code = "function publicationLimit(){return Prisma.raw(String(value))}";
  expect(checkSql(path, code)).toEqual([]);
  expect(checkSql(path, code.replace("String(value)", "value"))).toHaveLength(
    1,
  );
  expect(checkSql("src/example.ts", code)).toHaveLength(1);
});

test("section collection projections stay literal", () => {
  const path = "src/features/section-detail/server/section-page-core-query.ts";
  expect(checkSql(path, "const SECTION_CLASSES_SQL = `SELECT 1`")).toEqual([]);
  expect(
    checkSql(path, 'const SECTION_CLASSES_SQL = "SELECT " + input'),
  ).toHaveLength(1);
});

test("typed queries and adapter helpers follow named imports across modules", () => {
  const imports = `
    import { examCalendar as exams } from "@/generated/prisma/sql/examCalendar";
    import { typedStatement, prismaStatement } from "@/lib/db/typed-statement";
  `;
  for (const statement of [
    "tx.$queryRawTyped(exams(first, last))",
    "db.queryRaw(typedStatement(exams(first, last), types))",
    "db.queryRaw(prismaStatement(filters))",
  ]) {
    expect(checkSql("src/page.ts", imports + statement)).toEqual([]);
    expect(checkSql("src/page.ts", statement)).toHaveLength(1);
  }
  expect(
    checkSql(
      "src/page.ts",
      `${imports}db.queryRaw(typedStatement(input, types))`,
    ),
  ).toHaveLength(1);
});

test("plan checks only prefix the reviewed statement and bind its values", () => {
  const path = "scripts/check-query-plans.ts";
  const code = `db.query(\`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) \${query.sql}\`, query.values)`;
  expect(checkSql(path, code)).toEqual([]);
  expect(checkSql("src/example.ts", code)).toHaveLength(1);
  for (const other of [
    code.replace("query.sql", "input"),
    code.replace("query.values", "[]"),
    code.replace("EXPLAIN", "SELECT"),
  ])
    expect(checkSql(path, other)).toHaveLength(1);
});
