import { readFileSync } from "node:fs";
import { parse } from "svelte/compiler";
import ts from "typescript";

// Review changes here together with the corresponding input validation.
function approvedRaw(path: string, call: ts.CallExpression) {
  const fn = ts.findAncestor(call, ts.isFunctionDeclaration);
  const arg = call.arguments[0]?.getText();
  return (
    call.arguments.length === 1 &&
    ((path === "src/lib/db/sql-literals.ts" &&
      fn?.name?.text === "projectionColumns" &&
      arg === `\`\${alias}."\${column}"\``) ||
      (path === "src/lib/db/sql-literals.ts" &&
        fn?.name?.text === "publicationLimit" &&
        arg === "String(value)"))
  );
}

// Adapter SQL has no tag to distinguish values from syntax. Pin reviewed
// substitutions, including the calendar's numbered placeholder builder.
const sectionDetailPath =
  "src/features/section-detail/server/section-page-core-query.ts";
const sectionCollections = [
  "SECTION_TEACHERS_SQL",
  "SECTION_CLASSES_SQL",
  "SECTION_ASSIGNMENTS_SQL",
];
const adapterFragments = new Map([
  ["src/features/descriptions/server/descriptions-server.ts", ["column"]],
  ["src/features/young/server/young-home-activities.ts", ["eligibility"]],
  [
    "src/features/young/server/young-calendar-query.ts",
    [
      `predicates.length ? \` WHERE \${predicates.join(" AND ")}\` : ""`,
      "order",
    ],
  ],
  [
    sectionDetailPath,
    [
      ...sectionCollections,
      "SECTION_PAGE_EXAMS_SQL",
      "RELATED_SECTION_PREVIEW_SQL",
      "SECTION_PAGE_SCHEDULES_SQL",
    ],
  ],
]);

function reviewedText(path: string, sql: ts.Expression | undefined) {
  if (!sql) return false;
  if (ts.isStringLiteralLike(sql)) return true;
  const parts = adapterFragments.get(path);
  return (
    parts &&
    ts.isTemplateExpression(sql) &&
    sql.templateSpans.length === parts.length &&
    sql.templateSpans.every((span, i) => span.expression.getText() === parts[i])
  );
}

// Bind trusted constructors to their imports, independent of the business file.
function namedImports(file: ts.SourceFile) {
  const imports = new Map<string, string>();
  for (const node of file.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier)
    )
      continue;
    const bindings = node.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const item of bindings.elements) {
      const name = (item.propertyName ?? item.name).text;
      imports.set(item.name.text, `${node.moduleSpecifier.text}#${name}`);
    }
  }
  return imports;
}

function generatedQuery(
  arg: ts.Expression | undefined,
  imports: Map<string, string>,
) {
  if (!arg || !ts.isCallExpression(arg) || !ts.isIdentifier(arg.expression))
    return false;
  const source = imports.get(arg.expression.text);
  return !!source && /^@\/generated\/prisma\/sql\/(\w+)#\1$/.test(source);
}

function reviewedAdapter(
  path: string,
  arg: ts.Expression | undefined,
  imports: Map<string, string>,
) {
  if (!arg) return false;
  if (ts.isCallExpression(arg) && ts.isIdentifier(arg.expression)) {
    const helper = imports.get(arg.expression.text);
    if (helper === "@/lib/db/typed-statement#typedStatement")
      return (
        arg.arguments.length === 2 && generatedQuery(arg.arguments[0], imports)
      );
    if (helper === "@/lib/db/typed-statement#prismaStatement")
      return arg.arguments.length === 1 && ts.isIdentifier(arg.arguments[0]);
  }
  if (!ts.isObjectLiteralExpression(arg))
    return path === "src/lib/oauth/grant-usage.ts" && arg.getText() === "query";
  if (
    arg.properties.some(
      (p) => ts.isSpreadAssignment(p) || ts.isComputedPropertyName(p.name),
    )
  )
    return false;
  const field = arg.properties.find((p) => p.name?.getText() === "sql");
  if (!field) return false;
  if (ts.isShorthandPropertyAssignment(field))
    return path === "src/features/section-detail/server/section-page-query.ts";
  if (!ts.isPropertyAssignment(field)) return false;
  return reviewedText(path, field.initializer);
}

export function checkSql(path: string, source: string) {
  const issues: string[] = [];
  if (path.endsWith(".svelte")) {
    const { instance, module } = parse(source, { modern: true });
    const blocks = [module, instance]
      .flatMap((s) =>
        s
          ? [s.content as typeof s.content & { start: number; end: number }]
          : [],
      )
      .sort((a, b) => a.start - b.start);
    let offset = 0;
    source = blocks
      .map(({ start, end }) => {
        const before = source.slice(offset, start).replace(/[^\n]/g, "");
        offset = end;
        return `${before}${source.slice(start, end)};`;
      })
      .join("");
  }
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const imports = namedImports(file);
  function reject(node: ts.Node, message: string) {
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    issues.push(`${path}:${line} ${message}`);
  }
  function visit(node: ts.Node) {
    ts.forEachChild(node, visit);
    if (
      path === sectionDetailPath &&
      ts.isVariableDeclaration(node) &&
      sectionCollections.includes(node.name.getText()) &&
      (!node.initializer || !ts.isStringLiteralLike(node.initializer))
    )
      reject(node, "Section collection SQL must be a fixed literal");
    if (
      ts.isIdentifier(node) &&
      node.text === "Prisma" &&
      ts.isVariableDeclaration(node.parent) &&
      node.parent.initializer === node
    )
      reject(node, "Do not alias Prisma");

    if (
      (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
      /^(?:\$(query|execute)RawUnsafe|makeTypedQueryFactory)$/.test(node.text)
    )
      reject(node, "Unsafe SQL API");
    if (
      (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) ||
      ts.isImportSpecifier(node)
    ) {
      const name = node.propertyName ?? node.name;
      const key = ts.isStringLiteralLike(name) ? name.text : name.getText();
      if (
        key === "raw" ||
        (key === "Prisma" && node.propertyName) ||
        (ts.isBindingElement(node) &&
          ts.isVariableDeclaration(node.parent.parent) &&
          node.parent.parent.initializer?.getText() === "Prisma") ||
        [
          "$queryRawTyped",
          "$queryRaw",
          "$executeRaw",
          "queryRaw",
          "executeRaw",
        ].includes(key)
      )
        reject(node, "Keep Prisma SQL helpers on the Prisma namespace");
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.getText() === "querySectionPageRow" &&
      !reviewedText(path, node.arguments[1])
    )
      reject(node, "Unreviewed section query");
    if (
      !ts.isPropertyAccessExpression(node) &&
      !ts.isElementAccessExpression(node)
    )
      return;
    const owner = node.expression.getText();
    const method = ts.isPropertyAccessExpression(node)
      ? node.name.text
      : ts.isStringLiteralLike(node.argumentExpression)
        ? node.argumentExpression.text
        : undefined;
    const parent = node.parent;
    const call =
      ts.isCallExpression(parent) && parent.expression === node
        ? parent
        : undefined;
    const tag = ts.isTaggedTemplateExpression(parent) && parent.tag === node;
    const arg = call?.arguments[0];
    if (owner === "Prisma") {
      if (!method || method === "Sql" || (method === "sql" && !tag))
        reject(node, "Use a Prisma.sql tagged template");
      if (
        method === "join" &&
        (!call ||
          call.arguments.some(
            (a, i) =>
              ts.isSpreadElement(a) || (i > 0 && !ts.isStringLiteralLike(a)),
          ))
      )
        reject(node, "Use literal Prisma.join separators and wrappers");
    }
    if (
      method === "raw" &&
      owner !== "$state" &&
      owner !== "String" &&
      (owner === "Prisma" || call || tag) &&
      !(owner === "Prisma" && call && approvedRaw(path, call))
    )
      reject(node, "Unreviewed raw SQL fragment");
    if (
      method === "$queryRawTyped" &&
      (call?.arguments.length !== 1 || !generatedQuery(arg, imports))
    )
      reject(node, "Call a generated TypedSQL query directly");
    if (method === "$queryRaw" || method === "$executeRaw") {
      if (
        !ts.isTypeOfExpression(parent) &&
        !tag &&
        !(
          arg &&
          call?.arguments.length === 1 &&
          (ts.isIdentifier(arg) ||
            ts.isCallExpression(arg) ||
            (ts.isTaggedTemplateExpression(arg) &&
              arg.tag.getText() === "Prisma.sql"))
        )
      )
        reject(node, "Use a tagged template or a typed SQL builder");
    }
    if (
      (method === "queryRaw" || method === "executeRaw") &&
      !reviewedAdapter(path, arg, imports)
    )
      reject(node, "Unreviewed adapter SQL");
    if (
      method === "query" &&
      call &&
      !(arg && ts.isStringLiteralLike(arg)) &&
      !(
        path === "src/features/publications/server/publication-embeddings.ts" &&
        owner === "bindings.index"
      ) &&
      !(
        path === "scripts/check-query-plans.ts" &&
        owner === "db" &&
        arg?.getText() ===
          `\`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) \${query.sql}\`` &&
        call.arguments.length === 2 &&
        call.arguments[1]?.getText() === "query.values"
      ) &&
      !(
        path === "scripts/inspect-young-organizers.ts" &&
        arg?.getText() === 'sql.toString("utf8")'
      )
    )
      reject(node, "Use fixed driver SQL and bind values separately");
  }
  visit(file);
  return issues;
}

if (import.meta.main) {
  const files = new Bun.Glob(
    "{src,scripts,prisma}/**/*.{ts,js,mjs,cjs,mts,cts,tsx,jsx,svelte}",
  );
  for (const path of files.scanSync(".")) {
    if (
      path.startsWith("src/generated/") ||
      path.startsWith("prisma/typed-sql/") ||
      path.endsWith(".d.ts")
    )
      continue;
    const source = readFileSync(path, "utf8");
    if (!/raw|prisma|query|execute/i.test(source)) continue;
    for (const issue of checkSql(path, source)) {
      console.error(issue);
      process.exitCode = 1;
    }
  }
}
