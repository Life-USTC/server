import { coursesQuerySchema } from "@/lib/api/schemas/request-schemas";
import {
  courseDetailSchema,
  paginatedCourseResponseSchema,
} from "@/lib/api/schemas/response-schemas";
import { academicDetailRoute, academicListRoute } from "./academic-read-route";

export const getCoursesRoute = academicListRoute({
  subject: "course",
  querySchema: coursesQuerySchema,
  responseSchema: paginatedCourseResponseSchema,
  read: async (query) => {
    const { listCourseSummaries } = await import(
      "@/features/catalog/server/course-summary-read-model"
    );
    return listCourseSummaries(query);
  },
});

export const getCourseDetailRoute = academicDetailRoute({
  subject: "Course",
  responseSchema: courseDetailSchema,
  idKey: "jwId",
  read: async (id, locale) => {
    const { findCourseDetailByJwId } = await import(
      "@/features/catalog/server/course-section-read-queries"
    );
    return findCourseDetailByJwId(id, locale);
  },
});
