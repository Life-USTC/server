import { isObjectType, lexicographicSortSchema, printSchema } from "graphql";
import { validateGraphqlOperationRegistry } from "../src/lib/graphql/operations";
import { graphqlSchema } from "../src/lib/graphql/schema";

const mode = process.argv[2];
if (mode !== undefined && mode !== "--check") {
  throw new Error("Run bun run graphql:schema with the optional --check flag.");
}

// Business fields need explicit implementations. GraphQL's default field
// resolver is intended for DTO fields, never for an operation entry point.
for (const name of [
  "Query",
  "Mutation",
  "Catalog",
  "Workspace",
  "Account",
  "Community",
]) {
  const type = graphqlSchema.getType(name);
  if (!isObjectType(type))
    throw new Error(`Missing GraphQL object type ${name}`);
  for (const field of Object.values(type.getFields())) {
    if (!field.resolve)
      throw new Error(`Missing GraphQL resolver for ${name}.${field.name}`);
  }
}

validateGraphqlOperationRegistry();
const sdl = Bun.file(
  new URL("../docs/graphql/schema.graphql", import.meta.url),
);
const canonical = `${printSchema(lexicographicSortSchema(graphqlSchema))}\n`;
if (mode === "--check") {
  if ((await sdl.text()) !== canonical) {
    throw new Error(
      "GraphQL SDL needs formatting. Run bun run graphql:schema.",
    );
  }
} else {
  await Bun.write(sdl, canonical);
}
