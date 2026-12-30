import type { PersistedGraphqlOperationDefinition } from "../operation-types";

type MutationDefinitionInput = Omit<
  PersistedGraphqlOperationDefinition,
  "readOnly" | "requiresConfirmation"
>;

export function mutation(
  input: MutationDefinitionInput,
): PersistedGraphqlOperationDefinition {
  return {
    ...input,
    readOnly: false,
    requiresConfirmation: true,
  };
}

type FieldQueryInput = Pick<
  PersistedGraphqlOperationDefinition,
  "id" | "title" | "description"
> & {
  operationName: string;
  field: string;
  variables?: Readonly<Record<string, string>>;
  selection?: string;
};

function parentheses(parts: string[]) {
  return parts.length ? `(${parts.join(", ")})` : "";
}

export function fieldQuery(
  root: "catalog" | "community",
  input: FieldQueryInput,
): PersistedGraphqlOperationDefinition;
export function fieldQuery(
  root: "account" | "workspace",
  input: FieldQueryInput & { scope: `${string}:read` },
): PersistedGraphqlOperationDefinition;
// Build declarations and field arguments from the same names. All documents
// still pass the registry's GraphQL schema, scope, and budget checks.
export function fieldQuery(
  root: "catalog" | "community" | "account" | "workspace",
  {
    operationName,
    field,
    variables,
    selection,
    scope,
    ...metadata
  }: FieldQueryInput & { scope?: `${string}:read` },
): PersistedGraphqlOperationDefinition {
  return {
    ...metadata,
    destructive: false,
    openWorld: false,
    readOnly: true,
    requiresConfirmation: false,
    scopes: scope ? [scope] : [],
    get document() {
      const entries = Object.entries(variables ?? {});
      const parameters = parentheses(
        entries.map(([name, type]) => `$${name}: ${type}`),
      );
      const args = parentheses(entries.map(([name]) => `${name}: $${name}`));
      const children = selection ? ` { ${selection} }` : "";
      return `query ${operationName}${parameters} {
        ${root} { ${field}${args}${children} }
      }`;
    },
  };
}
