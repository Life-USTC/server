import type { ScheduleListFilters } from "@/features/catalog/lib/schedule-filters";
import { listPublicSchedules } from "@/features/catalog/server/schedule-read-model";
import { handleRouteError } from "@/lib/api/helpers";
import { schemaJsonResponse } from "@/lib/api/responses";
import { schedulesQuerySchema } from "@/lib/api/schemas/catalog-query-schemas";
import { paginatedScheduleResponseSchema } from "@/lib/api/schemas/schedule-response-schema-core";
import { catalogPageInput } from "./academic-read-route";

export async function getSchedulesRoute(request: Request) {
  try {
    const input = catalogPageInput(
      request,
      schedulesQuerySchema,
      "Invalid schedule query",
    );
    if (input instanceof Response) return input;
    const {
      locale,
      cacheHeaders,
      parsed: { query: parsedQuery, pagination },
    } = input;
    const filters = {
      sectionId: parsedQuery.sectionId,
      sectionJwId: parsedQuery.sectionJwId,
      sectionCode: parsedQuery.sectionCode,
      teacherId: parsedQuery.teacherId,
      teacherCode: parsedQuery.teacherCode,
      roomId: parsedQuery.roomId,
      roomJwId: parsedQuery.roomJwId,
      dateFrom: parsedQuery.dateFrom,
      dateTo: parsedQuery.dateTo,
      weekday: parsedQuery.weekday,
    } satisfies ScheduleListFilters;

    return schemaJsonResponse(
      paginatedScheduleResponseSchema,
      await listPublicSchedules({
        filters,
        locale,
        page: pagination.page,
        pageSize: pagination.pageSize,
      }),
      { headers: cacheHeaders },
    );
  } catch (error) {
    return handleRouteError("Failed to fetch schedules", error);
  }
}
