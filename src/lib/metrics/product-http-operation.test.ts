import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getExplicitMcpToolScopeNames,
  getMcpFeatureOperation,
} from "../mcp/tool-scopes";
import { productHttpOperation } from "./product-http-operation";

test("each MCP tool maps directly or delegates to GraphQL", () => {
  assert.deepEqual(
    getExplicitMcpToolScopeNames().filter(
      (name) => !getMcpFeatureOperation(name),
    ),
    ["graphql_operation_run"],
  );
});
test("product routes distinguish intentional opens, data loads and saved lists", () => {
  const resolve = (path: string, method = "GET") => {
    const url = new URL(path, "https://example.org");
    return productHttpOperation(url.pathname, method, url.searchParams)
      ?.feature;
  };
  assert.deepEqual(resolve("/campus/map"), "campus.map");
  for (const child of ["lessons", "records", "transit"])
    assert.deepEqual(resolve("/campus/map/" + child), undefined);
  assert.deepEqual(resolve("/campus/map", "POST"), undefined);
  assert.deepEqual(
    resolve("/catalog/sections?list=saved"),
    "workspace.saved-item",
  );
  assert.deepEqual(resolve("/api/catalog/rooms/123/map"), "campus.room");
  assert.deepEqual(resolve("/api/catalog/rooms/123/map/other"), undefined);
  assert.deepEqual(
    resolve("/catalog/young-organizers/12"),
    "catalog.organizer",
  );
  assert.deepEqual(
    resolve("/catalog/young-organizers?list=saved"),
    "workspace.saved-item",
  );
  assert.deepEqual(resolve("/news/sources"), "publication.source");
});
