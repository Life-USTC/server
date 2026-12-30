import type { PersistedGraphqlOperationDefinition } from "../operation-types";
import { fieldQuery } from "./helpers";

export const accountGraphqlOperationDefinitions = [
  fieldQuery("account", {
    id: "account.profile.get.v1",
    title: "Get account profile",
    description: "Returns the current account's private profile.",
    operationName: "AccountProfile",
    field: "profile",
    selection: /* GraphQL */ `
      id
      email
      username
      name
      image
      isAdmin
      createdAt
      updatedAt
    `,
    scope: "account.profile:read",
  }),
  fieldQuery("account", {
    id: "account.client_activity.get.v1",
    title: "Get current OAuth client activity",
    description:
      "Returns only activity performed by the calling OAuth client for the current user.",
    operationName: "AccountClientActivity",
    field: "clientActivity",
    variables: { cursor: "String", limit: "Int" },
    selection: /* GraphQL */ `
      items {
        id
        action
        outcome
        channel
        createdAt
        targetType
      }
      nextCursor
    `,
    scope: "account.client-activity:read",
  }),
] as const satisfies readonly PersistedGraphqlOperationDefinition[];
