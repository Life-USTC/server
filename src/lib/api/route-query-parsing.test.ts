import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod";
import { parseRouteQuery } from "./route-query-parsing";

test("query parsing uses the first value for filters and pagination", () => {
  const params = new URLSearchParams(
    "name=first&name=second&page=2&page=8&size=3&size=5&__proto__=extra",
  );
  const schema = z.object({ name: z.string() });
  assert.deepEqual(
    parseRouteQuery(params, schema, "Invalid query", {
      pagination: { pageSizeParam: "size" },
    }),
    { query: { name: "first" }, pagination: { page: 2, pageSize: 3, skip: 3 } },
  );
});
