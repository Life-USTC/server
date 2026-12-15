import { graphqlSchemaSdl } from "../src/lib/graphql/resources";

const snapshot = Bun.file(
  new URL("../docs/graphql/schema.graphql", import.meta.url),
);
const mode = process.argv[2];

if (mode === undefined) {
  await Bun.write(snapshot, graphqlSchemaSdl);
} else if (mode === "--check") {
  if (
    !(await snapshot.exists()) ||
    (await snapshot.text()) !== graphqlSchemaSdl
  ) {
    console.error(
      "GraphQL SDL is stale. Run bun run graphql:schema to regenerate it.",
    );
    process.exitCode = 1;
  }
} else {
  console.error("Run bun run graphql:schema with the optional --check flag.");
  process.exitCode = 1;
}
