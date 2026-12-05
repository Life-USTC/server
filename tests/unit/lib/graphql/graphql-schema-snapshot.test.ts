import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { graphqlSchemaSdl } from "@/lib/graphql/resources";

it("graphql.schema-evolution", async () => {
  const snapshot = new URL(
    "../../../../docs/graphql/schema.graphql",
    import.meta.url,
  );
  await expect(graphqlSchemaSdl).toMatchFileSnapshot(fileURLToPath(snapshot));
});
