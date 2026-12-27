import { teachersQuerySchema } from "@/lib/api/schemas/request-schemas";
import {
  paginatedTeacherResponseSchema,
  teacherDetailSchema,
} from "@/lib/api/schemas/response-schemas";
import { academicDetailRoute, academicListRoute } from "./academic-read-route";

const teacherReads = () =>
  import("@/features/catalog/server/teacher-summary-read-model");

export const getTeachersRoute = academicListRoute({
  subject: "teacher",
  querySchema: teachersQuerySchema,
  responseSchema: paginatedTeacherResponseSchema,
  read: async (query) => (await teacherReads()).listTeacherSummaries(query),
});

export const getTeacherDetailRoute = academicDetailRoute({
  subject: "Teacher",
  responseSchema: teacherDetailSchema,
  idKey: "id",
  read: async (id, locale) =>
    (await teacherReads()).findTeacherDetailById(id, locale),
});
