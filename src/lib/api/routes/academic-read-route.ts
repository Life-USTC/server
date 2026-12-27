import type { z } from "zod";
import type { AppLocale } from "@/i18n/config";
import {
  handleRouteError,
  type normalizePagination,
  notFound,
  parseRouteQuery,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import { parseAcademicRouteId } from "./academic-route-helpers";
import { resolvePublicCatalogLocale } from "./request-locale";

type ResponseSchema = Parameters<typeof schemaJsonResponse>[0];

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
  return async (request: Request) => {
    const { searchParams } = new URL(request.url);
    const localeResolution = resolvePublicCatalogLocale(searchParams);
    if (localeResolution instanceof Response) return localeResolution;

    const parsed = parseRouteQuery(
      searchParams,
      querySchema,
      `Invalid ${subject} query`,
      {
        logErrors: true,
      },
    );
    if (parsed instanceof Response) return parsed;

    const { locale, cacheHeaders } = localeResolution;
    const {
      locale: _locale,
      page: _page,
      pageSize: _pageSize,
      ...filters
    } = parsed.query;
    try {
      const data = await read({
        filters,
        locale,
        pagination: parsed.pagination,
      });
      return schemaJsonResponse(responseSchema, data, {
        headers: cacheHeaders,
      });
    } catch (error) {
      return handleRouteError(`Failed to fetch ${subject}s`, error);
    }
  };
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
  return async (request: Request, params: Record<IdKey, string>) => {
    try {
      const id = parseAcademicRouteId(params[idKey], `${label} ID`);
      if (id instanceof Response) return id;

      const localeResolution = resolvePublicCatalogLocale(request);
      if (localeResolution instanceof Response) return localeResolution;

      const { locale, cacheHeaders } = localeResolution;
      const data = await read(id, locale);
      return data
        ? schemaJsonResponse(responseSchema, data, { headers: cacheHeaders })
        : notFound(`${subject} not found`);
    } catch (error) {
      return handleRouteError(`Failed to fetch ${label}`, error);
    }
  };
}
