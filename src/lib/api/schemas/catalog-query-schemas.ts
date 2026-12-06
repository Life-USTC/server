import * as z from "zod";
import {
  courseAdvancedFilters,
  sectionAdvancedFilters,
  teacherAdvancedFilters,
  validateNumericFilters,
} from "@/features/catalog/lib/catalog-advanced-filters";
import {
  CATALOG_MAX_PAGE,
  SECTION_SCHEDULE_MAX_LIMIT,
} from "@/features/catalog/lib/catalog-list-query";
import { catalogSearchSchema } from "@/features/catalog/lib/catalog-search-schema";
import { APP_LOCALES, DEFAULT_LOCALE } from "@/i18n/config";
import {
  booleanQuerySchema,
  dateQuerySchema,
  integerQueryRangeSchema,
  integerQuerySchema,
  integerStringRangeSchema,
  integerStringSchema,
  paginationPageSizeParam,
} from "./request-schema-primitives";

const catalogPaginationPageSizeSchema = integerStringRangeSchema({
  minimum: 1,
  maximum: 100,
  message: "pageSize must be between 1 and 100",
});

const catalogPageSchema = integerStringRangeSchema({
  minimum: 1,
  maximum: CATALOG_MAX_PAGE,
  message: `page must be between 1 and ${CATALOG_MAX_PAGE}`,
});

const catalogIdSchema = integerStringSchema
  .transform((value) => String(Number(value)))
  .meta({ override: { type: "integer", format: "int64" } });

const weekdayQuerySchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 7,
  message: "Weekday must be between 1 and 7",
});

const sectionScheduleLimitSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: SECTION_SCHEDULE_MAX_LIMIT,
  message: `Limit must be between 1 and ${SECTION_SCHEDULE_MAX_LIMIT}`,
});

export const catalogLocaleQuerySchema = z.object({
  locale: z.enum(APP_LOCALES).default(DEFAULT_LOCALE),
});

export const catalogSectionHistoryQuerySchema = catalogLocaleQuerySchema.extend(
  {
    page: catalogPageSchema.optional(),
    pageSize: paginationPageSizeParam(catalogPaginationPageSizeSchema),
  },
);

export const sectionsQuerySchema = catalogLocaleQuerySchema
  .extend({
    ...sectionAdvancedFilters.shape,
    courseId: catalogIdSchema.optional(),
    courseJwId: catalogIdSchema.optional(),
    semesterId: catalogIdSchema.optional(),
    semesterJwId: catalogIdSchema.optional(),
    campusId: catalogIdSchema.optional(),
    departmentId: catalogIdSchema.optional(),
    teacherId: catalogIdSchema.optional(),
    teacherCode: z.string().trim().min(1).optional(),
    search: catalogSearchSchema.optional(),
    ids: z.string().trim().optional(),
    jwIds: z.string().trim().optional(),
    page: catalogPageSchema.optional(),
    pageSize: paginationPageSizeParam(catalogPaginationPageSizeSchema),
  })
  .superRefine(validateNumericFilters);

export const schedulesQuerySchema = catalogLocaleQuerySchema.extend({
  sectionId: integerQuerySchema.optional(),
  sectionJwId: integerQuerySchema.optional(),
  sectionCode: z.string().trim().min(1).optional(),
  teacherId: integerQuerySchema.optional(),
  teacherCode: z.string().trim().min(1).optional(),
  roomId: integerQuerySchema.optional(),
  roomJwId: integerQuerySchema.optional(),
  weekday: weekdayQuerySchema.optional(),
  dateFrom: dateQuerySchema().optional(),
  dateTo: dateQuerySchema().optional(),
  page: catalogPageSchema.optional(),
  pageSize: paginationPageSizeParam(catalogPaginationPageSizeSchema),
});

export const sectionSchedulesQuerySchema = catalogLocaleQuerySchema
  .extend({
    dateFrom: dateQuerySchema().optional(),
    dateTo: dateQuerySchema().optional(),
    limit: sectionScheduleLimitSchema
      .optional()
      .describe(
        "Legacy array mode only; defaults to 200 when page and pageSize are omitted.",
      ),
    page: integerQueryRangeSchema({
      minimum: 1,
      maximum: 100000,
      message: "Invalid page",
    }).optional(),
    pageSize: integerQueryRangeSchema({
      minimum: 1,
      maximum: 100,
      message: "Invalid pageSize",
    }).optional(),
  })
  .refine(
    (query) =>
      query.limit === undefined ||
      (query.page === undefined && query.pageSize === undefined),
    { message: "Use either limit or page/pageSize", path: ["limit"] },
  )
  .overwrite((query) =>
    query.page === undefined && query.pageSize === undefined
      ? { ...query, limit: query.limit ?? SECTION_SCHEDULE_MAX_LIMIT }
      : query,
  );

export const sectionDetailQuerySchema = catalogLocaleQuerySchema.extend({
  includeExams: booleanQuerySchema.optional(),
  includeSchedules: booleanQuerySchema.optional(),
  includeTeacherDepartments: booleanQuerySchema.optional(),
});

export const teachersQuerySchema = catalogLocaleQuerySchema
  .extend({
    ...teacherAdvancedFilters.shape,
    departmentId: catalogIdSchema.optional(),
    search: catalogSearchSchema.optional(),
    page: catalogPageSchema.optional(),
    pageSize: paginationPageSizeParam(catalogPaginationPageSizeSchema),
  })
  .superRefine(validateNumericFilters);

export const coursesQuerySchema = catalogLocaleQuerySchema
  .extend({
    ...courseAdvancedFilters.shape,
    search: catalogSearchSchema.optional(),
    educationLevelId: catalogIdSchema.optional(),
    categoryId: catalogIdSchema.optional(),
    classTypeId: catalogIdSchema.optional(),
    page: catalogPageSchema.optional(),
    pageSize: paginationPageSizeParam(catalogPaginationPageSizeSchema),
  })
  .superRefine(validateNumericFilters);
