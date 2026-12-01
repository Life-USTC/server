import { describe, expect, it } from "vitest";
import {
  createPersistedGraphqlOperationRegistry,
  createPublicGraphqlOperationsManifest,
} from "@/lib/graphql/operations";

describe("persisted GraphQL operation registry", () => {
  it("derives variable and root-field metadata for custom definitions", () => {
    const registry = createPersistedGraphqlOperationRegistry([
      {
        id: "workspace_overview.v1",
        title: "Workspace overview",
        description: "Reads the current workspace overview.",
        document:
          "query WorkspaceOverview($atTime: DateTime) { workspace { overview(atTime: $atTime) { today } } }",
        scopes: ["workspace.overview:read"],
        readOnly: true,
        destructive: false,
        openWorld: false,
        requiresConfirmation: false,
      },
    ]);

    expect(createPublicGraphqlOperationsManifest(registry)).toEqual({
      schemaVersion: 1,
      operations: [
        {
          id: "workspace_overview.v1",
          title: "Workspace overview",
          description: "Reads the current workspace overview.",
          scopes: ["workspace.overview:read"],
          readOnly: true,
          destructive: false,
          openWorld: false,
          requiresConfirmation: false,
          operationName: "WorkspaceOverview",
          operationType: "query",
          rootField: "workspace",
          variables: [{ name: "atTime", type: "DateTime", required: false }],
        },
      ],
    });
  });

  it("rejects duplicate IDs and inconsistent safety metadata", () => {
    const base = {
      id: "catalog.v1",
      title: "Catalog",
      description: "Reads catalog data.",
      document: "query Catalog { catalog { currentSemester { jwId } } }",
      scopes: [] as string[],
      readOnly: true,
      destructive: false,
      openWorld: false,
      requiresConfirmation: false,
    };

    expect(() => createPersistedGraphqlOperationRegistry([base, base])).toThrow(
      'duplicate id "catalog.v1"',
    );
    expect(() =>
      createPersistedGraphqlOperationRegistry([
        { ...base, destructive: true, requiresConfirmation: true },
      ]),
    ).toThrow("marks a query as destructive");
    expect(() =>
      createPersistedGraphqlOperationRegistry([
        { ...base, scopes: ["admin:read"] },
      ]),
    ).toThrow('unsupported scope "admin:read"');
    expect(() =>
      createPersistedGraphqlOperationRegistry([
        {
          ...base,
          document:
            'query Catalog { catalog { currentSemester { jwId } } community { user(identifier: "x") { id } } }',
        },
      ]),
    ).toThrow("must select exactly one root field");
    expect(() =>
      createPersistedGraphqlOperationRegistry([
        {
          ...base,
          id: "workspace.combined.v1",
          document:
            "query CombinedWorkspace { workspace { overview { today } todos { pageInfo { total } } } }",
          scopes: ["workspace.overview:read"],
        },
      ]),
    ).toThrow("must select exactly one field");
  });
});
