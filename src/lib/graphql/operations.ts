import {
  type DocumentNode,
  type FragmentDefinitionNode,
  Kind,
  type OperationDefinitionNode,
  parse,
  print,
  type SelectionSetNode,
  validate,
  visit,
} from "graphql";
import { PUBLIC_REST_SCOPES } from "@/lib/oauth/scope-registry";
import {
  GRAPHQL_LIMITS,
  GRAPHQL_OPERATIONS_MANIFEST_VERSION,
} from "./constants";
import {
  analyzeGraphqlOperation,
  countGraphqlTopLevelFields,
} from "./operation-analysis";
import { persistedGraphqlOperationDefinitions } from "./operation-definitions/index";
import type { PersistedGraphqlOperationDefinition } from "./operation-types";
import { graphqlSchema } from "./schema";

export type PersistedGraphqlOperationVariable = Readonly<{
  name: string;
  required: boolean;
  type: string;
}>;

export type RegisteredPersistedGraphqlOperation = Readonly<
  Omit<PersistedGraphqlOperationDefinition, "document"> & {
    document: DocumentNode;
    operationName: string;
    operationType: "mutation" | "query";
    rootField: string;
    variables: readonly PersistedGraphqlOperationVariable[];
  }
>;

export type PublicPersistedGraphqlOperation = Readonly<
  Omit<RegisteredPersistedGraphqlOperation, "document">
>;

export type PublicGraphqlOperationsManifest = Readonly<{
  operations: readonly PublicPersistedGraphqlOperation[];
  schemaVersion: typeof GRAPHQL_OPERATIONS_MANIFEST_VERSION;
}>;

function requireInvariant(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition)
    throw new Error(`Invalid persisted GraphQL operation: ${message}`);
}

function requireTrimmedValue(value: string, field: string) {
  requireInvariant(
    value.length > 0 && value === value.trim(),
    `${field} must be a non-empty trimmed string`,
  );
}

function selectionDepth(
  selectionSet: SelectionSetNode,
  fragments: ReadonlyMap<string, FragmentDefinitionNode>,
  fragmentStack = new Set<string>(),
): number {
  let max = 0;

  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FRAGMENT_SPREAD) {
      const fragmentName = selection.name?.value;
      if (!fragmentName || fragmentStack.has(fragmentName)) continue;
      const fragment = fragments.get(fragmentName);
      if (!fragment) continue;
      fragmentStack.add(fragmentName);
      max = Math.max(
        max,
        selectionDepth(fragment.selectionSet, fragments, fragmentStack),
      );
      fragmentStack.delete(fragmentName);
      continue;
    }

    max = Math.max(
      max,
      1 +
        (selection.selectionSet
          ? selectionDepth(selection.selectionSet, fragments, fragmentStack)
          : 0),
    );
  }

  return max;
}

function validateDocumentBudgets(
  id: string,
  document: DocumentNode,
  operation: OperationDefinitionNode,
) {
  let aliases = 0;
  let directives = 0;
  let introspectionFields = 0;
  visit(document, {
    Directive() {
      directives += 1;
    },
    Field(node) {
      if (node.alias) aliases += 1;
      if (node.name.value.startsWith("__")) introspectionFields += 1;
    },
  });

  const fragments = new Map(
    document.definitions.flatMap((definition) =>
      definition.kind === Kind.FRAGMENT_DEFINITION
        ? [[definition.name.value, definition] as const]
        : [],
    ),
  );
  const analysis = analyzeGraphqlOperation({
    document,
    operationName: operation.name?.value,
    variables: {},
  });

  requireInvariant(
    aliases <= GRAPHQL_LIMITS.aliases,
    `operation "${id}" exceeds the alias budget`,
  );
  requireInvariant(
    directives <= GRAPHQL_LIMITS.directives,
    `operation "${id}" exceeds the directive budget`,
  );
  requireInvariant(
    selectionDepth(operation.selectionSet, fragments) <= GRAPHQL_LIMITS.depth,
    `operation "${id}" exceeds the depth budget`,
  );
  requireInvariant(
    countGraphqlTopLevelFields(document, operation) <=
      GRAPHQL_LIMITS.topLevelFields,
    `operation "${id}" exceeds the top-level field budget`,
  );
  requireInvariant(
    analysis.estimatedCost <= GRAPHQL_LIMITS.cost,
    `operation "${id}" exceeds the cost budget`,
  );
  requireInvariant(
    introspectionFields === 0,
    `operation "${id}" must not use introspection fields`,
  );
}

const definitionsById = new Map<string, PersistedGraphqlOperationDefinition>();
for (const definition of persistedGraphqlOperationDefinitions) {
  requireTrimmedValue(definition.id, "id");
  requireInvariant(
    /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)*$/.test(definition.id),
    `id "${definition.id}" is not stable`,
  );
  requireInvariant(
    !definitionsById.has(definition.id),
    `duplicate id "${definition.id}"`,
  );
  definitionsById.set(definition.id, definition);
}

const registeredById = new Map<string, RegisteredPersistedGraphqlOperation>();
const operationNames = new Set<string>();

// Validate a registered operation before using it. CI also validates the
// complete registry, including entries an individual Worker may never use.
function registerPersistedGraphqlOperation(
  definition: PersistedGraphqlOperationDefinition,
): RegisteredPersistedGraphqlOperation {
  const cached = registeredById.get(definition.id);
  if (cached) return cached;

  requireTrimmedValue(definition.title, "title");
  requireTrimmedValue(definition.description, "description");
  requireInvariant(
    new Set(definition.scopes).size === definition.scopes.length,
    `operation "${definition.id}" has duplicate scopes`,
  );
  for (const scope of definition.scopes) {
    requireTrimmedValue(scope, "scope");
    requireInvariant(
      PUBLIC_REST_SCOPES.includes(scope as (typeof PUBLIC_REST_SCOPES)[number]),
      `operation "${definition.id}" has unsupported scope "${scope}"`,
    );
  }

  const document = parse(definition.document, {
    maxTokens: GRAPHQL_LIMITS.tokens,
  });
  const validationErrors = validate(graphqlSchema, document);
  requireInvariant(
    validationErrors.length === 0,
    `operation "${definition.id}" does not match the schema: ${
      validationErrors[0]?.message ?? "unknown validation error"
    }`,
  );
  const operations = document.definitions.filter(
    (node) => node.kind === Kind.OPERATION_DEFINITION,
  );
  requireInvariant(
    operations.length === 1,
    `operation "${definition.id}" must contain exactly one operation`,
  );
  const [operation] = operations;
  requireInvariant(
    operation?.operation === "query" || operation?.operation === "mutation",
    `operation "${definition.id}" must be a query or mutation`,
  );
  const operationName = operation.name?.value;
  requireInvariant(operationName, `operation "${definition.id}" must be named`);
  requireInvariant(
    !operationNames.has(operationName),
    `duplicate operation name "${operationName}"`,
  );

  const [root] = operation.selectionSet.selections;
  requireInvariant(
    operation.selectionSet.selections.length === 1 && root?.kind === Kind.FIELD,
    `operation "${definition.id}" must select exactly one root field`,
  );
  const rootField = root.name.value;

  if (
    operation.operation === "query" &&
    (rootField === "account" || rootField === "workspace")
  ) {
    const fields = root.selectionSet?.selections;
    requireInvariant(
      fields?.length === 1 && fields[0].kind === Kind.FIELD,
      `${rootField} operation "${definition.id}" must select exactly one field`,
    );
    requireInvariant(
      definition.scopes.length === 1 && definition.scopes[0].endsWith(":read"),
      `${rootField} operation "${definition.id}" requires exactly one read scope`,
    );
  } else if (operation.operation === "query") {
    requireInvariant(
      definition.scopes.length === 0,
      `public query "${definition.id}" must not require feature scopes`,
    );
  }

  requireInvariant(
    operation.operation === "query"
      ? definition.readOnly
      : !definition.readOnly,
    `operation "${definition.id}" has inconsistent readOnly metadata`,
  );
  requireInvariant(
    !definition.destructive || operation.operation === "mutation",
    `operation "${definition.id}" marks a query as destructive`,
  );
  requireInvariant(
    !definition.openWorld || operation.operation === "mutation",
    `operation "${definition.id}" marks a query as open-world`,
  );
  requireInvariant(
    operation.operation !== "mutation" || definition.requiresConfirmation,
    `mutation "${definition.id}" requires confirmation`,
  );
  requireInvariant(
    !definition.destructive || definition.requiresConfirmation,
    `destructive operation "${definition.id}" requires confirmation`,
  );
  requireInvariant(
    operation.operation !== "mutation" ||
      definition.scopes.some((scope) => scope.endsWith(":write")),
    `mutation "${definition.id}" requires a write scope`,
  );

  validateDocumentBudgets(definition.id, document, operation);
  const variables = Object.freeze(
    (operation.variableDefinitions ?? []).map((variable) =>
      Object.freeze({
        name: variable.variable.name.value,
        type: print(variable.type),
        required: variable.type.kind === Kind.NON_NULL_TYPE,
      }),
    ),
  );

  const registered = Object.freeze({
    ...definition,
    document,
    scopes: Object.freeze([...definition.scopes]),
    variables,
    operationName,
    operationType: operation.operation,
    rootField,
  });

  operationNames.add(operationName);
  registeredById.set(definition.id, registered);
  return registered;
}

export function getGraphqlPersistedOperation(id: string) {
  const definition = definitionsById.get(id);
  return definition && registerPersistedGraphqlOperation(definition);
}

export function validateGraphqlOperationRegistry() {
  persistedGraphqlOperationDefinitions.forEach(
    registerPersistedGraphqlOperation,
  );
}

export function getGraphqlMutationScopes() {
  return new Map(
    persistedGraphqlOperationDefinitions
      .map(registerPersistedGraphqlOperation)
      .filter((operation) => operation.operationType === "mutation")
      .map((operation) => [operation.rootField, operation.scopes] as const),
  );
}

export function createPublicGraphqlOperationsManifest(): PublicGraphqlOperationsManifest {
  const operations = persistedGraphqlOperationDefinitions
    .map(registerPersistedGraphqlOperation)
    .map((operation) =>
      Object.freeze({
        id: operation.id,
        title: operation.title,
        description: operation.description,
        operationName: operation.operationName,
        operationType: operation.operationType,
        rootField: operation.rootField,
        variables: operation.variables,
        scopes: Object.freeze([...operation.scopes].sort()),
        readOnly: operation.readOnly,
        destructive: operation.destructive,
        openWorld: operation.openWorld,
        requiresConfirmation: operation.requiresConfirmation,
      }),
    )
    .sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    );

  return Object.freeze({
    schemaVersion: GRAPHQL_OPERATIONS_MANIFEST_VERSION,
    operations: Object.freeze(operations),
  });
}
