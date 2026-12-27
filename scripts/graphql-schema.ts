import { lexicographicSortSchema, printSchema } from "graphql";
import { validateGraphqlOperationRegistry } from "../src/lib/graphql/operations";
import { graphqlSchema } from "../src/lib/graphql/schema";

const schemaSdl = `${printSchema(lexicographicSortSchema(graphqlSchema))}\n`;

const snapshot = Bun.file(
  new URL("../docs/graphql/schema.graphql", import.meta.url),
);
const mode = process.argv[2];

if (mode === undefined) {
  await Bun.write(snapshot, schemaSdl);
} else if (mode === "--check") {
  validateGraphqlOperationRegistry();
  if (!(await snapshot.exists()) || (await snapshot.text()) !== schemaSdl) {
    console.error(
      "GraphQL SDL is stale. Run bun run graphql:schema to regenerate it.",
    );
    process.exitCode = 1;
  }
} else {
  console.error("Run bun run graphql:schema with the optional --check flag.");
  process.exitCode = 1;
}
