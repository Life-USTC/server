import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { OpenApiDocument } from "@/features/api-docs/lib/docs-navigation";
import { apiHelp, apiShortcuts } from "./help";
import { apiHelpLink } from "./help-link";

test("help links reach every published API operation and resolve local schema references", () => {
  const spec: OpenApiDocument = JSON.parse(
    readFileSync(
      new URL("../../../public/openapi.generated.json", import.meta.url),
      "utf8",
    ),
  );
  const remaining = new Set(
    Object.keys(spec.paths).filter((path) => path.startsWith("/api/")),
  );
  for (const template of Object.values(apiShortcuts)) {
    if (template === "/api/graphql") continue;
    const [path, query] = template.split("{?");
    assert.ok(spec.paths[path]?.get, path);
    if (!query) continue;
    const operation = spec.paths[path].get as {
      parameters: { in: string; name: string }[];
    };
    const params = operation.parameters
      .filter((p) => p.in === "query")
      .map((p) => p.name);
    for (const name of query.slice(0, -1).split(","))
      assert.ok(params.includes(name), template);
  }
  const pending = ["/api"];
  for (const path of pending) {
    const help = apiHelp(spec, path, "https://example.org");
    assert.ok(help, path);
    for (const child of help.children) {
      const url = new URL(child.help, "https://example.org");
      assert.equal(url.pathname, "/api");
      assert.equal(url.searchParams.get("help"), child.path);
      assert.ok(child.path.startsWith(`${path}/`));
      assert.ok(!child.path.slice(path.length + 1).includes("/"));
      pending.push(child.path);
    }
    if (!remaining.delete(path)) continue;
    assert.deepEqual(help.operations, spec.paths[path]);
    for (const [, name] of JSON.stringify(help).matchAll(
      /"#\/components\/schemas\/([^"]+)"/g,
    )) {
      assert.ok(
        help.components?.schemas &&
          Object.hasOwn(help.components.schemas, name),
        `${path} misses ${name}`,
      );
    }
  }
  assert.deepEqual([...remaining], []);
});

test("help links use templates for calendar credentials and nested asset names", () => {
  assert.equal(
    apiHelpLink("/api/calendar-feeds/[credential].ics"),
    '</api?help=%2Fapi%2Fcalendar-feeds%2F%7Bcredential%7D.ics>; rel="service-doc"',
  );
  assert.equal(
    apiHelpLink("/api/catalog/young-events/images/[...path]"),
    '</api?help=%2Fapi%2Fcatalog%2Fyoung-events%2Fimages%2F%7Bpath%7D>; rel="service-doc"',
  );
  assert.equal(apiHelpLink("/api/[...path]"), '</api>; rel="service-doc"');
});
