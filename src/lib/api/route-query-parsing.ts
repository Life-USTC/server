import type { z } from "zod";
import { normalizePagination, type PaginationOptions } from "./pagination";
import {
  type ParseRouteOptions,
  parseRouteInput,
} from "./route-validation-parsing";

export type ParseRouteQueryOptions = ParseRouteOptions & {
  pagination?: PaginationOptions;
};

function searchParamsInput(searchParams: URLSearchParams) {
  const input: Record<string, string | undefined> = Object.create(null);
  for (const [key, value] of searchParams) {
    if (!Object.hasOwn(input, key)) input[key] = value;
  }
  return input;
}

export function parseRouteSearchParams<TSchema extends z.ZodObject>(
  searchParams: URLSearchParams,
  schema: TSchema,
  message: string,
  options?: ParseRouteOptions,
): z.output<TSchema> | Response {
  return parseRouteInput(
    searchParamsInput(searchParams),
    schema,
    message,
    options,
  );
}

export function parseRouteQuery<TSchema extends z.ZodObject>(
  searchParams: URLSearchParams,
  schema: TSchema,
  message: string,
  options?: ParseRouteQueryOptions,
):
  | {
      query: z.output<TSchema>;
      pagination: ReturnType<typeof normalizePagination>;
    }
  | Response {
  const input = searchParamsInput(searchParams);
  const query = parseRouteInput(input, schema, message, options);
  if (query instanceof Response) {
    return query;
  }

  const pagination = options?.pagination;

  return {
    query,
    pagination: normalizePagination({
      ...pagination,
      page: input[pagination?.pageParam ?? "page"],
      pageSize: input[pagination?.pageSizeParam ?? "pageSize"],
    }),
  };
}
