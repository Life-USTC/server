import type { McpServer } from "@modelcontextprotocol/server";
import schemaSdl from "../../../docs/graphql/schema.graphql?raw";
import {
  GRAPHQL_OPERATIONS_RESOURCE_URI,
  GRAPHQL_SCHEMA_RESOURCE_URI,
} from "./constants";

// The same SDL defines the executable schema and this public resource.
export { schemaSdl };

let graphqlOperationsManifest: Promise<string> | undefined;

export function getGraphqlOperationsManifest() {
  graphqlOperationsManifest ??= import("./operations").then(
    ({ createPublicGraphqlOperationsManifest }) =>
      `${JSON.stringify(createPublicGraphqlOperationsManifest(), null, 2)}\n`,
  );
  return graphqlOperationsManifest;
}

export function registerGraphqlResources(server: McpServer) {
  server.registerResource(
    "graphql_schema_sdl",
    GRAPHQL_SCHEMA_RESOURCE_URI,
    {
      title: "Life@USTC GraphQL schema",
      description: "Canonical public GraphQL SDL.",
      mimeType: "text/plain",
    },
    (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/plain",
          text: schemaSdl,
        },
      ],
    }),
  );

  server.registerResource(
    "graphql_operations_manifest",
    GRAPHQL_OPERATIONS_RESOURCE_URI,
    {
      title: "Life@USTC GraphQL operations manifest",
      description:
        "Versioned registered GraphQL operation metadata and safety capabilities. Operation documents are never exposed.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: await getGraphqlOperationsManifest(),
        },
      ],
    }),
  );
}
