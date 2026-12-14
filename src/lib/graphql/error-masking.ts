import {
  GraphQLError,
  type GraphQLFormattedError,
  type GraphQLType,
  getNullableType,
  isInputObjectType,
  isListType,
  Kind,
  print,
  typeFromAST,
} from "graphql";
import {
  type MaskError,
  maskError as maskUnexpectedGraphqlError,
} from "graphql-yoga";
import { graphqlSchema } from "./schema";

const SAFE_GRAPHQL_ERROR_CODES = new Set([
  "BAD_USER_INPUT",
  "FORBIDDEN",
  "NOT_FOUND",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
  "UNAUTHENTICATED",
]);

function hasTrustedGraphqlErrorChain(value: unknown): value is GraphQLError {
  const seen = new Set<unknown>();
  let current: unknown = value;

  try {
    while (current != null) {
      if (seen.has(current)) return false;
      seen.add(current);

      if (current instanceof GraphQLError) {
        if (current.originalError == null) return true;
        current = current.originalError;
        continue;
      }

      if (!(current instanceof Error) || !("originalError" in current)) {
        return false;
      }
      const originalError = current.originalError;
      if (
        !(originalError instanceof Error) ||
        !("extensions" in current) ||
        !("extensions" in originalError) ||
        current.message !== originalError.message ||
        current.extensions !== originalError.extensions
      ) {
        return false;
      }
      current = originalError;
    }
  } catch {
    return false;
  }

  return false;
}

function isSafeGraphqlError(error: unknown): error is GraphQLError {
  return (
    hasTrustedGraphqlErrorChain(error) &&
    typeof error.extensions.code === "string" &&
    SAFE_GRAPHQL_ERROR_CODES.has(error.extensions.code)
  );
}

// GraphQL.js includes the rejected value (sometimes the whole input object)
// in coercion errors. Only use the variable definition and schema for guidance.
export function safeVariableError(error: GraphQLError): GraphQLError {
  const node = error.nodes?.[0];
  if (
    error.path ||
    node?.kind !== Kind.VARIABLE_DEFINITION ||
    !(error.originalError instanceof GraphQLError) ||
    !hasTrustedGraphqlErrorChain(error)
  ) {
    return error;
  }

  const variable = node.variable.name.value;
  let field = variable;
  let expected = typeFromAST(graphqlSchema, node.type);
  // The nested path is only available in the prefix before the scalar error.
  // Fall back to the declared variable if the path is absent or unrecognized.
  const prefix = error.message.slice(0, -error.originalError.message.length);
  const location = / at "(\w+)((?:\.\w+|\[\d+\])+)"; $/.exec(prefix);
  if (location?.[1] === variable) {
    for (const [segment, key] of location[2].matchAll(/\.(\w+)|\[\d+\]/g)) {
      const parent = getNullableType(expected);
      const child: GraphQLType | undefined =
        key && isInputObjectType(parent)
          ? parent.getFields()[key]?.type
          : !key && isListType(parent)
            ? parent.ofType
            : undefined;
      if (!child) break;
      field += segment;
      expected = child;
    }
  }
  const type = getNullableType(expected);
  let hint = `Expected type "${expected ?? print(node.type)}".`;
  if (isInputObjectType(type)) {
    hint = `Check the field names and required values for ${type.name}.`;
  } else if (type?.toString() === "DateTime") {
    hint = "Use an ISO 8601 datetime with a timezone.";
  }
  return new GraphQLError(`Invalid value for "$${field}". ${hint}`, {
    nodes: node,
    extensions: error.extensions,
  });
}

export const maskGraphqlError: MaskError = (error, message, isDev) => {
  if (error instanceof GraphQLError) {
    const variable = safeVariableError(error);
    if (variable !== error) return variable;
  }
  if (isSafeGraphqlError(error)) return error;
  return maskUnexpectedGraphqlError(error, message, isDev);
};

export function formatMaskedGraphqlError(
  error: GraphQLError,
): GraphQLFormattedError {
  const candidate =
    error.originalError instanceof GraphQLError ? error.originalError : error;
  const safe = isSafeGraphqlError(candidate);
  return {
    message: safe ? candidate.message : "Unexpected error.",
    extensions: safe ? candidate.extensions : { code: "INTERNAL_SERVER_ERROR" },
    ...(error.locations ? { locations: error.locations } : {}),
    ...(error.path ? { path: error.path } : {}),
  };
}
