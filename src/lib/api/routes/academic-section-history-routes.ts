import { paginatedSectionHistoryResponseSchema } from "@/features/catalog/lib/section-history-response-schemas";
import type { SectionHistoryScope } from "@/features/catalog/server/section-history-read-model";
import { notFound } from "@/lib/api/helpers";
import { schemaJsonResponse } from "@/lib/api/responses";
import { catalogSectionHistoryQuerySchema } from "@/lib/api/schemas/catalog-query-schemas";
import { catalogPageInput } from "./academic-read-route";
import { parseAcademicRouteId } from "./academic-route-helpers";
import { readRoute } from "./read-route";

async function getSectionHistoryRoute(
  request: Request,
  scope: SectionHistoryScope,
) {
  return readRoute(
    catalogPageInput(
      request,
      catalogSectionHistoryQuerySchema,
      "Invalid section history query",
    ),
    "Failed to fetch section history",
    async ({ locale, cacheHeaders, parsed }) => {
      const { listSectionHistory } = await import(
        "@/features/catalog/server/section-history-read-model"
      );
      const history = await listSectionHistory({
        scope,
        locale,
        pagination: parsed.pagination,
      });
      return history
        ? schemaJsonResponse(paginatedSectionHistoryResponseSchema, history, {
            headers: cacheHeaders,
          })
        : notFound(
            scope.kind === "course" ? "Course not found" : "Teacher not found",
          );
    },
  );
}

export function getCourseSectionHistoryRoute(
  request: Request,
  params: { jwId: string },
) {
  const jwId = parseAcademicRouteId(params.jwId, "course ID");
  return jwId instanceof Response
    ? jwId
    : getSectionHistoryRoute(request, { kind: "course", jwId });
}

export function getTeacherSectionHistoryRoute(
  request: Request,
  params: { id: string },
) {
  const id = parseAcademicRouteId(params.id, "teacher ID");
  return id instanceof Response
    ? id
    : getSectionHistoryRoute(request, { kind: "teacher", id });
}
