import { describe, expect, it } from "vitest";
import openApi from "../../../../public/openapi.generated.json";

const PROTECTED_MUTATIONS = [
  ["put", "/api/workspace/young-event-subscriptions/{youngId}"],
  ["put", "/api/workspace/young-organizer-subscriptions/{organizerId}"],
  ["post", "/api/workspace/young-notifications/{id}/read"],
  ["patch", "/api/admin/comments/{id}"],
  ["patch", "/api/admin/descriptions/{id}"],
  ["delete", "/api/admin/homeworks/{id}"],
  ["post", "/api/admin/suspensions"],
  ["patch", "/api/admin/suspensions/{id}"],
  ["patch", "/api/admin/users/{id}"],
  ["post", "/api/workspace/bus-preferences"],
  ["patch", "/api/workspace/subscriptions"],
  ["patch", "/api/workspace/subscriptions/{jwId}"],
  ["delete", "/api/workspace/subscriptions"],
  ["post", "/api/workspace/subscriptions/batch"],
  ["post", "/api/workspace/subscriptions/import-codes"],
  ["post", "/api/community/comments"],
  ["patch", "/api/community/comments/{id}"],
  ["delete", "/api/community/comments/{id}"],
  ["post", "/api/community/comments/{id}/reactions"],
  ["delete", "/api/community/comments/{id}/reactions"],
  ["delete", "/api/community/comments/batch"],
  ["post", "/api/workspace/link-pins"],
  ["post", "/api/workspace/link-pins/batch"],
  ["post", "/api/community/descriptions"],
  ["post", "/api/community/section-homeworks"],
  ["patch", "/api/community/section-homeworks/{id}"],
  ["delete", "/api/community/section-homeworks/{id}"],
  ["post", "/api/ingestion/publications/batches"],
  ["post", "/api/ingestion/publications/images/{hash}"],
  ["put", "/api/ingestion/publications/objects/{batchId}/{kind}/{sha256}"],
  ["post", "/api/ingestion/publications/objects/plan"],
  ["put", "/api/workspace/homeworks/{id}/completion"],
  ["put", "/api/workspace/homeworks/completions"],
  ["post", "/api/mcp"],
  ["post", "/api/workspace/todos"],
  ["patch", "/api/workspace/todos/{id}"],
  ["delete", "/api/workspace/todos/{id}"],
  ["patch", "/api/workspace/todos/batch"],
  ["delete", "/api/workspace/todos/batch"],
  ["post", "/api/workspace/uploads"],
  ["patch", "/api/workspace/uploads/{id}"],
  ["delete", "/api/workspace/uploads/{id}"],
  ["post", "/api/workspace/uploads/complete"],
  ["put", "/api/workspace/uploads/object"],
] as const;

const EXPECTED_STORAGE_FAILURES = [
  ["get", "/api/ingestion/publications/images"],
  ["put", "/api/ingestion/publications/images/{hash}"],
  ["get", "/api/publications/images/{hash}"],
  ["get", "/api/publications/objects/{kind}/{sha256}"],
  ["get", "/api/catalog/young-events/images/{path}"],
  ["get", "/api/catalog/weather"],
] as const;

type Operation = {
  responses?: Record<
    string,
    { headers?: Record<string, { schema?: { type?: string } }> }
  >;
};

const paths = openApi.paths as Record<string, Record<string, Operation>>;

describe("OpenAPI rate-limit response contract", () => {
  it("documents the current-poster resolver as an uncached redirect, without storage retry responses", () => {
    for (const path of [
      "/api/catalog/young-events/by-id/{youngId}/image",
      "/api/catalog/young-events/{youngId}/image",
    ]) {
      const responses = paths[path]?.get?.responses;
      expect(responses).toHaveProperty("302");
      expect(responses).toHaveProperty("404");
      expect(responses).not.toHaveProperty("503");
    }
  });

  it("documents 429/503 on protected mutations and dependency failures on reads", () => {
    const expected = new Set(
      [
        ...PROTECTED_MUTATIONS,
        ...EXPECTED_STORAGE_FAILURES,
        ["get", "/api/catalog/weather"],
      ].map(([method, path]) => `${method} ${path}`),
    );
    const documented = new Set<string>();

    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        if (!operation.responses?.["429"] && !operation.responses?.["503"]) {
          continue;
        }
        documented.add(`${method} ${path}`);
      }
    }

    expect(documented).toEqual(expected);
  });

  it.each(PROTECTED_MUTATIONS)(
    "%s %s exposes Retry-After for both rejection modes",
    (method, path) => {
      const responses = paths[path]?.[method]?.responses;

      for (const status of ["429", "503"]) {
        expect(
          responses?.[status]?.headers?.["Retry-After"],
          `${method} ${path} ${status}`,
        ).toMatchObject({ schema: { type: "integer" } });
      }
    },
  );

  it.each(EXPECTED_STORAGE_FAILURES)(
    "%s %s exposes Retry-After for dependency failures",
    (method, path) => {
      expect(
        paths[path]?.[method]?.responses?.["503"]?.headers?.["Retry-After"],
      ).toMatchObject({ schema: { type: "integer" } });
    },
  );
});
