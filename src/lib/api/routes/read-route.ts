import type { z } from "zod";
import {
  handleRouteError,
  type PaginationOptions,
  parseRouteQuery,
  parseRouteSearchParams,
} from "@/lib/api/helpers";

type ReadError = string | ((error: unknown) => Response);

export async function readRoute<Input>(
  input: Input | Response,
  failure: ReadError,
  read: (input: Input) => Response | Promise<Response>,
) {
  if (input instanceof Response) return input;
  try {
    return await read(input);
  } catch (error) {
    return typeof failure === "string"
      ? handleRouteError(failure, error)
      : failure(error);
  }
}

export function readPage<Query extends z.ZodObject>(
  searchParams: URLSearchParams,
  schema: Query,
  messages: { invalid: string; failed: ReadError },
  read: (
    input: Exclude<ReturnType<typeof parseRouteQuery<Query>>, Response>,
  ) => Promise<Response>,
  pagination?: PaginationOptions,
) {
  return readRoute(
    parseRouteQuery(searchParams, schema, messages.invalid, {
      pagination,
      logErrors: true,
    }),
    messages.failed,
    read,
  );
}

export function readQuery<Query extends z.ZodObject>(
  request: Request,
  schema: Query,
  messages: { invalid: string; failed: ReadError },
  read: (query: z.output<Query>) => Promise<Response>,
) {
  return readRoute(
    parseRouteSearchParams(
      new URL(request.url).searchParams,
      schema,
      messages.invalid,
      {
        logErrors: true,
      },
    ),
    messages.failed,
    read,
  );
}
