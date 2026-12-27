import type { z } from "zod";
import type { AppLocale } from "@/i18n/config";
import {
  type normalizePagination,
  notFound,
  parseRouteQuery,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import { parseAcademicRouteId } from "./academic-route-helpers";
import { readRoute } from "./read-route";
import { resolvePublicCatalogLocale } from "./request-locale";

type ResponseSchema = Parameters<typeof schemaJsonResponse>[0];

export function catalogReadInput<Parsed>(
  request: Request,
  parse: (params: URLSearchParams) => Parsed | Response,
) {
  const { searchParams } = new URL(request.url);
  const locale = resolvePublicCatalogLocale(searchParams);
  if (locale instanceof Response) return locale;
  const parsed = parse(searchParams);
  return parsed instanceof Response ? parsed : { ...locale, parsed };
}

export function catalogPageInput<Query extends z.ZodObject>(
  request: Request,
  schema: Query,
  invalid: string,
) {
  return catalogReadInput(request, (params) =>
    parseRouteQuery(params, schema, invalid, { logErrors: true }),
  );
}

export function academicListRoute<Query extends z.ZodObject>({
  subject,
  querySchema,
  responseSchema,
  read,
}: {
  subject: "course" | "section" | "teacher";
  querySchema: Query;
  responseSchema: ResponseSchema;
  read: (input: {
    filters: Omit<z.output<Query>, "locale" | "page" | "pageSize">;
    locale: AppLocale;
    pagination: ReturnType<typeof normalizePagination>;
  }) => Promise<unknown>;
}) {
  const invalid = `Invalid ${subject} query`;
  const failed = `Failed to fetch ${subject}s`;
  return async (request: Request) =>
    readRoute(
      catalogPageInput(request, querySchema, invalid),
      failed,
      async ({ locale, cacheHeaders, parsed: { query, pagination } }) => {
        const {
          locale: _locale,
          page: _page,
          pageSize: _pageSize,
          ...filters
        } = query;
        return schemaJsonResponse(
          responseSchema,
          await read({ filters, locale, pagination }),
          { headers: cacheHeaders },
        );
      },
    );
}

export function academicDetailRoute<IdKey extends "id" | "jwId">({
  subject,
  responseSchema,
  idKey,
  read,
}: {
  subject: "Course" | "Teacher";
  responseSchema: ResponseSchema;
  idKey: IdKey;
  read: (id: number, locale: AppLocale) => Promise<unknown>;
}) {
  const label = subject.toLowerCase();
  return (request: Request, params: Record<IdKey, string>) =>
    readRoute(params, `Failed to fetch ${label}`, async (params) => {
      const id = parseAcademicRouteId(params[idKey], `${label} ID`);
      if (id instanceof Response) return id;
      const locale = resolvePublicCatalogLocale(request);
      if (locale instanceof Response) return locale;
      const data = await read(id, locale.locale);
      return data
        ? schemaJsonResponse(responseSchema, data, {
            headers: locale.cacheHeaders,
          })
        : notFound(`${subject} not found`);
    });
}
