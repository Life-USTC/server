import {
  GraphQLError,
  type GraphQLObjectType,
  type GraphQLResolveInfo,
} from "graphql";
import { collectSubfields } from "graphql/execution/collectFields";
import { GRAPHQL_LIMITS } from "./constants";

export type GraphqlPageInput = {
  page?: number | null;
  pageSize?: number | null;
};

type ServicePage = {
  data: readonly unknown[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export const graphqlPageResolvers = {
  items: (page: ServicePage) => page.data,
  pageInfo: (page: ServicePage) => page.pagination,
};

/** Honor aliases, fragments and @skip/@include exactly as the executor does. */
export function needsExactPage(
  info: GraphQLResolveInfo,
  type: "CoursePage" | "YoungEventPage",
) {
  const pageType = info.schema.getType(type) as GraphQLObjectType;
  const infoType = info.schema.getType("PageInfo") as GraphQLObjectType;
  const fields = collectSubfields(
    info.schema,
    info.fragments,
    info.variableValues,
    pageType,
    info.fieldNodes,
  );
  for (const nodes of fields.values()) {
    if (nodes[0].name.value === "unknownDateCount") return true;
    if (nodes[0].name.value !== "pageInfo") continue;
    const meta = collectSubfields(
      info.schema,
      info.fragments,
      info.variableValues,
      infoType,
      nodes,
    );
    if (
      [...meta.values()].some(([field]) =>
        ["total", "totalPages"].includes(field.name.value),
      )
    )
      return true;
  }
  return false;
}

export function normalizeGraphqlPage(input: GraphqlPageInput | null = {}) {
  const page = input?.page ?? 1;
  const pageSize = input?.pageSize ?? GRAPHQL_LIMITS.defaultPageSize;

  if (page < 1 || page > GRAPHQL_LIMITS.page) {
    throw new GraphQLError(
      `page must be between 1 and ${GRAPHQL_LIMITS.page}.`,
      {
        extensions: { code: "BAD_USER_INPUT" },
      },
    );
  }
  if (pageSize < 1 || pageSize > GRAPHQL_LIMITS.pageSize) {
    throw new GraphQLError(
      `pageSize must be between 1 and ${GRAPHQL_LIMITS.pageSize}.`,
      { extensions: { code: "BAD_USER_INPUT" } },
    );
  }

  return { page, pageSize };
}

export function paginateGraphqlArray<T>(
  values: readonly T[],
  input: GraphqlPageInput | null = {},
) {
  const { page, pageSize } = normalizeGraphqlPage(input);
  const start = (page - 1) * pageSize;
  const total = values.length;

  return {
    data: values.slice(start, start + pageSize),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}
