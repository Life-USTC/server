import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { graphqlSchemaSdl } from "@/lib/graphql/resources";
import {
  classifyGraphqlDangerousChanges,
  findGraphqlBreakingChanges,
} from "@/lib/graphql/schema-diff";

const snapshotRelativePath = "docs/graphql/schema.graphql";
const snapshotPath = fileURLToPath(
  new URL(`../../../../${snapshotRelativePath}`, import.meta.url),
);

describe("GraphQL schema snapshot", () => {
  it("graphql.schema-evolution", async () => {
    await expect(graphqlSchemaSdl).toMatchFileSnapshot(snapshotPath);
  });

  it("does not break the configured base schema", () => {
    if (process.env.GRAPHQL_SCHEMA_SKIP_BASE_COMPATIBILITY === "true") return;

    const basePath = process.env.GRAPHQL_SCHEMA_BASE_PATH;
    if (!basePath) return;
    const previousSnapshot = readFileSync(basePath, "utf8");

    const breakingChanges = findGraphqlBreakingChanges(
      previousSnapshot,
      graphqlSchemaSdl,
    );
    expect(
      breakingChanges,
      breakingChanges
        .map((change) => `${change.type}: ${change.description}`)
        .join("\n"),
    ).toEqual([]);

    const dangerousChanges = classifyGraphqlDangerousChanges(
      previousSnapshot,
      graphqlSchemaSdl,
    ).blocked;
    expect(
      dangerousChanges,
      dangerousChanges
        .map((change) => `${change.type}: ${change.description}`)
        .join("\n"),
    ).toEqual([]);
  });
});
