import { z } from "zod";
import { sectionHistoryEntrySchema } from "@/features/catalog/lib/section-history-response-schemas";
import { courseSchema } from "@/lib/api/schemas/academic-course-response-schemas";
import {
  paginatedCourseResponseSchema,
  paginatedSectionResponseSchema,
  paginatedTeacherResponseSchema,
} from "@/lib/api/schemas/academic-paginated-response-schemas";
import {
  courseDetailSchema,
  sectionSummarySchema,
  teacherDetailSchema,
} from "@/lib/api/schemas/academic-section-response-schemas";
import { teacherListSchema } from "@/lib/api/schemas/academic-teacher-response-schemas";
import { matchSectionCodesResponseSchema } from "@/lib/api/schemas/misc-response-schema-core";
import { paginationSchema } from "@/lib/api/schemas/response-schema-primitives";
import { roomMapResponseSchema } from "@/lib/api/schemas/room-map-schemas";
import {
  paginatedScheduleResponseSchema,
  sectionScheduleWithContextSchema,
} from "@/lib/api/schemas/schedule-response-schema-core";
import { weatherSnapshotResponseSchema } from "@/lib/api/schemas/weather-response-schemas";
import {
  paginatedYoungEventResponseSchema,
  paginatedYoungOrganizerResponseSchema,
  youngEventDetailSchema,
  youngEventSummarySchema,
  youngOrganizerSummarySchema,
} from "@/lib/api/schemas/young-event-schemas";
import {
  exactFailureOutputSchema,
  exactSuccessOutput,
  type McpToolOutputSchema,
  objectOutputSchema,
} from "./builders";
import {
  compactCourseSchema,
  compactSemesterSchema,
} from "./catalog-context-schemas";
import {
  compactCatalogExamSchema,
  compactCatalogTeacherSchema,
  compactMatchSectionSchema,
  compactPublicScheduleSchema,
  compactScopedScheduleSchema,
  compactSectionContextSchema,
  compactSectionDetailSchema,
  compactSectionSummarySchema,
  compactTeacherDetailSchema,
  courseDetailMcpSchema,
  fullCatalogExamSchema,
  paginatedCourseDefaultMcpSchema,
  paginatedCourseFullMcpSchema,
  paginatedScheduleDefaultMcpSchema,
  paginatedScheduleFullMcpSchema,
  paginatedSectionDefaultMcpSchema,
  paginatedSectionFullMcpSchema,
  paginatedSemesterMcpSchema,
  paginatedTeacherDefaultMcpSchema,
  paginatedTeacherFullMcpSchema,
  scheduleEntryMcpSchema,
  sectionCalendarFeedOutputSchema,
  sectionCompactMcpSchema,
  sectionContextFullSchema,
  sectionDetailMcpSchema,
  sectionGetDefaultSchema,
  sectionGetFullSchema,
  teacherDetailMcpSchema,
} from "./catalog-schemas";
import {
  compactLocalizedSubscriptionSectionSchema,
  subscriptionFullSectionSchema,
} from "./workspace-schemas";

export const weatherNoDataSchema = z.strictObject({
  success: z.literal(true),
  locationKey: z.enum(["ustc-main", "ustc-gaoxin"]),
  hasData: z.literal(false),
  message: z.string(),
});

export const weatherDefaultSchema = z.union([
  z.strictObject({
    ...weatherSnapshotResponseSchema.omit({ extensions: true }).shape,
    success: z.literal(true),
  }),
  weatherNoDataSchema,
]);

export const weatherFullSchema = z.union([
  z.strictObject({
    ...weatherSnapshotResponseSchema.shape,
    success: z.literal(true),
  }),
  weatherNoDataSchema,
]);

// The list keeps identity, timing, signup facts and classification.
export const compactYoungEventSchema = youngEventSummarySchema.omit({
  createdAt: true,
  lastSeenAt: true,
  categoryCode: true,
  moduleCode: true,
  formCode: true,
  activityLevelCode: true,
  departmentId: true,
  upstreamOrganizerIds: true,
  upstreamSponsorIds: true,
  tagIds: true,
  signupScopeCode: true,
  signupDepartmentIds: true,
  requiresSignupInfo: true,
  allowedAttachmentTypes: true,
  onlineMeetingInfo: true,
  externalSponsor: true,
  department: true,
  organizer: true,
  imageUrl: true,
  grades: true,
  sponsor: true,
  contactName: true,
  contactTel: true,
  duration: true,
  serviceHour: true,
  sumHours: true,
  sumPersons: true,
  partakeNum: true,
  favCount: true,
  limitNum: true,
  createdAtUpstream: true,
  auditedAt: true,
  updatedAtUpstream: true,
  places: true,
});

export const youngEventPaginationSchema =
  paginatedYoungEventResponseSchema.shape.pagination;

export const youngEventListDefaultSchema = objectOutputSchema({
  data: z.array(compactYoungEventSchema),
  pagination: youngEventPaginationSchema,
  unknownDateCount: z.number().int().nonnegative(),
  source: paginatedYoungEventResponseSchema.shape.meta.shape.source,
});

export const youngEventListFullSchema = objectOutputSchema({
  data: z.array(youngEventSummarySchema),
  pagination: youngEventPaginationSchema,
  unknownDateCount: z.number().int().nonnegative(),
  source: paginatedYoungEventResponseSchema.shape.meta.shape.source,
});

// Default mode keeps the sanitized rich text — it is the point of fetching one
// event — and only withholds the verbatim upstream payload.
export const youngEventGetDefaultSchema = objectOutputSchema({
  youngId: z.string(),
  event: youngEventDetailSchema.omit({ rawJson: true }).nullable(),
});

export const youngEventGetFullSchema = objectOutputSchema({
  youngId: z.string(),
  event: youngEventDetailSchema.nullable(),
});

export const youngOrganizerListSchema = objectOutputSchema({
  data: z.array(youngOrganizerSummarySchema),
  pagination: paginatedYoungOrganizerResponseSchema.shape.pagination,
});

export const youngOrganizerGetSchema = objectOutputSchema({
  organizerId: z.string(),
  organizer: youngOrganizerSummarySchema.nullable(),
});

const compactHistoryEntry = compactSectionSummarySchema.extend({
  retiredAt: sectionHistoryEntrySchema.shape.retiredAt,
});
const historyModes = {
  default: z.union([
    exactSuccessOutput({
      data: z.array(compactHistoryEntry),
      pagination: paginationSchema,
    }),
    exactFailureOutputSchema,
  ]),
  full: z.union([
    exactSuccessOutput({
      data: z.array(sectionHistoryEntrySchema),
      pagination: paginationSchema,
    }),
    exactFailureOutputSchema,
  ]),
};
const advertisedHistory = objectOutputSchema({
  data: z.array(z.union([compactHistoryEntry, sectionHistoryEntrySchema])),
  pagination: paginationSchema,
});

export const catalogAcademicModeOutputSchemas = {
  catalog_course_search: {
    default: paginatedCourseDefaultMcpSchema,
    full: paginatedCourseFullMcpSchema,
  },
  catalog_course_section_list: historyModes,
  catalog_course_get: {
    default: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        course: compactCourseSchema,
        sectionCount: z.number().int().nonnegative(),
        hint: z.string(),
      }),
      exactFailureOutputSchema.extend({
        found: z.literal(false),
        course: z.null(),
      }),
    ]),
    full: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        course: courseDetailSchema,
        sectionCount: z.number().int().nonnegative(),
        hint: z.string(),
      }),
      exactFailureOutputSchema.extend({
        found: z.literal(false),
        course: z.null(),
      }),
    ]),
  },
  catalog_section_search: {
    default: paginatedSectionDefaultMcpSchema,
    full: paginatedSectionFullMcpSchema,
  },
  catalog_section_get: {
    default: sectionGetDefaultSchema,
    full: sectionGetFullSchema,
  },
  catalog_section_match_preview: {
    default: z.union([
      exactSuccessOutput({
        ...matchSectionCodesResponseSchema.omit({ sections: true }).shape,
        sections: z.array(compactMatchSectionSchema),
        note: z.string(),
      }),
      exactFailureOutputSchema,
    ]),
    full: z.union([
      exactSuccessOutput({
        ...matchSectionCodesResponseSchema.shape,
        note: z.string(),
      }),
      exactFailureOutputSchema,
    ]),
  },
  catalog_teacher_search: {
    default: paginatedTeacherDefaultMcpSchema,
    full: paginatedTeacherFullMcpSchema,
  },
  catalog_teacher_section_list: historyModes,
  catalog_teacher_get: {
    default: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        teacher: compactTeacherDetailSchema,
      }),
      exactFailureOutputSchema.extend({
        found: z.literal(false),
        teacher: z.null(),
      }),
    ]),
    full: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        teacher: teacherDetailSchema,
      }),
      exactFailureOutputSchema.extend({
        found: z.literal(false),
        teacher: z.null(),
      }),
    ]),
  },
  catalog_schedule_list: {
    default: z.union([
      paginatedScheduleDefaultMcpSchema,
      exactFailureOutputSchema,
    ]),
    full: z.union([paginatedScheduleFullMcpSchema, exactFailureOutputSchema]),
  },
  catalog_section_schedule_list: {
    default: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        section: compactSectionContextSchema,
        schedules: z.array(compactScopedScheduleSchema),
      }),
      exactFailureOutputSchema,
    ]),
    full: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        section: sectionContextFullSchema,
        schedules: z.array(sectionScheduleWithContextSchema),
      }),
      exactFailureOutputSchema,
    ]),
  },
  catalog_section_exam_list: {
    default: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        section: compactSectionContextSchema,
        exams: z.array(compactCatalogExamSchema),
      }),
      exactFailureOutputSchema,
    ]),
    full: z.union([
      exactSuccessOutput({
        found: z.literal(true),
        section: sectionContextFullSchema,
        exams: z.array(fullCatalogExamSchema),
      }),
      exactFailureOutputSchema,
    ]),
  },
} satisfies Record<string, Record<"default" | "full", McpToolOutputSchema>>;

export type CatalogAcademicModeToolName =
  keyof typeof catalogAcademicModeOutputSchemas;

export const catalogAdvertisedOutputSchemas: Record<
  CatalogAcademicModeToolName,
  McpToolOutputSchema
> = {
  catalog_course_search: objectOutputSchema({
    data: z.array(z.union([compactCourseSchema, courseSchema])),
    pagination: paginatedCourseResponseSchema.shape.pagination,
  }),
  catalog_course_section_list: advertisedHistory,
  catalog_course_get: objectOutputSchema({
    course: z.union([compactCourseSchema, courseDetailMcpSchema]).nullable(),
    sectionCount: z.number().int().nonnegative(),
  }),
  catalog_section_search: objectOutputSchema({
    data: z.array(z.union([compactSectionSummarySchema, sectionSummarySchema])),
    pagination: paginatedSectionResponseSchema.shape.pagination,
  }),
  catalog_section_get: objectOutputSchema({
    section: z.union([compactSectionDetailSchema, sectionDetailMcpSchema]),
  }),
  catalog_section_match_preview: objectOutputSchema({
    ...matchSectionCodesResponseSchema.omit({ sections: true }).shape,
    sections: z.array(
      z.union([compactMatchSectionSchema, sectionCompactMcpSchema]),
    ),
    note: z.string(),
  }),
  catalog_teacher_search: objectOutputSchema({
    data: z.array(z.union([compactCatalogTeacherSchema, teacherListSchema])),
    pagination: paginatedTeacherResponseSchema.shape.pagination,
  }),
  catalog_teacher_section_list: advertisedHistory,
  catalog_teacher_get: objectOutputSchema({
    teacher: z
      .union([compactTeacherDetailSchema, teacherDetailMcpSchema])
      .nullable(),
  }),
  catalog_schedule_list: objectOutputSchema({
    data: z.array(
      z.union([compactPublicScheduleSchema, scheduleEntryMcpSchema]),
    ),
    pagination: paginatedScheduleResponseSchema.shape.pagination,
  }),
  catalog_section_schedule_list: objectOutputSchema({
    section: z.union([compactSectionContextSchema, sectionContextFullSchema]),
    schedules: z.array(
      z.union([compactScopedScheduleSchema, sectionScheduleWithContextSchema]),
    ),
  }),
  catalog_section_exam_list: objectOutputSchema({
    section: z.union([compactSectionContextSchema, sectionContextFullSchema]),
    exams: z.array(z.union([compactCatalogExamSchema, fullCatalogExamSchema])),
  }),
};

export const catalogNonAcademicModeOutputSchemas = {
  catalog_rooms_map: {
    default: roomMapResponseSchema.extend({ success: z.boolean() }),
    full: roomMapResponseSchema.extend({ success: z.boolean() }),
  },
  catalog_section_calendar_feed_get: {
    default: sectionCalendarFeedOutputSchema(
      compactLocalizedSubscriptionSectionSchema,
    ),
    full: sectionCalendarFeedOutputSchema(subscriptionFullSectionSchema),
  },
  catalog_weather_get: {
    default: weatherDefaultSchema,
    full: weatherFullSchema,
  },
  catalog_young_event_list: {
    default: youngEventListDefaultSchema,
    full: youngEventListFullSchema,
  },
  catalog_young_event_get: {
    default: youngEventGetDefaultSchema,
    full: youngEventGetFullSchema,
  },
  catalog_young_organizer_list: {
    default: youngOrganizerListSchema,
    full: youngOrganizerListSchema,
  },
  catalog_young_organizer_get: {
    default: youngOrganizerGetSchema,
    full: youngOrganizerGetSchema,
  },
} satisfies Record<string, Record<"default" | "full", McpToolOutputSchema>>;

function advertisedCatalogOutputSchema(name: CatalogAcademicModeToolName) {
  return catalogAdvertisedOutputSchemas[name];
}

export const catalogToolOutputSchemas: Record<string, McpToolOutputSchema> = {
  catalog_rooms_map: roomMapResponseSchema.extend({ success: z.boolean() }),
  catalog_section_calendar_feed_get: objectOutputSchema({
    section: z
      .union([
        compactLocalizedSubscriptionSectionSchema,
        subscriptionFullSectionSchema,
      ])
      .nullable(),
    calendarPath: z.string(),
    calendarUrl: z.string(),
  }),
  catalog_link_list: objectOutputSchema({
    query: z.string().nullable(),
    total: z.number().int().nonnegative(),
    returned: z.number().int().nonnegative(),
    pagination: paginationSchema,
    links: z.array(
      z.strictObject({
        slug: z.string(),
        title: z.string(),
        url: z.string(),
        description: z.string(),
        icon: z.string(),
        group: z.string(),
      }),
    ),
  }),
  catalog_weather_get: objectOutputSchema({
    ...weatherSnapshotResponseSchema.shape,
    locationKey: z.enum(["ustc-main", "ustc-gaoxin"]),
    hasData: z.boolean(),
  }),
  catalog_young_event_list: objectOutputSchema({
    data: z.array(z.union([compactYoungEventSchema, youngEventSummarySchema])),
    pagination: youngEventPaginationSchema,
    unknownDateCount: z.number().int().nonnegative(),
    source: paginatedYoungEventResponseSchema.shape.meta.shape.source,
  }),
  catalog_young_event_get: objectOutputSchema({
    youngId: z.string(),
    event: z
      .union([
        youngEventDetailSchema.omit({ rawJson: true }),
        youngEventDetailSchema,
      ])
      .nullable(),
  }),
  catalog_young_organizer_list: youngOrganizerListSchema,
  catalog_young_organizer_get: youngOrganizerGetSchema,
  catalog_course_search: advertisedCatalogOutputSchema("catalog_course_search"),
  catalog_course_section_list: advertisedCatalogOutputSchema(
    "catalog_course_section_list",
  ),
  catalog_course_get: advertisedCatalogOutputSchema("catalog_course_get"),
  catalog_semester_list: paginatedSemesterMcpSchema,
  catalog_semester_current: objectOutputSchema({
    semester: compactSemesterSchema.nullable(),
  }),
  catalog_section_get: advertisedCatalogOutputSchema("catalog_section_get"),
  catalog_section_search: advertisedCatalogOutputSchema(
    "catalog_section_search",
  ),
  catalog_section_match_preview: advertisedCatalogOutputSchema(
    "catalog_section_match_preview",
  ),
  catalog_teacher_search: advertisedCatalogOutputSchema(
    "catalog_teacher_search",
  ),
  catalog_teacher_section_list: advertisedCatalogOutputSchema(
    "catalog_teacher_section_list",
  ),
  catalog_teacher_get: advertisedCatalogOutputSchema("catalog_teacher_get"),
  catalog_schedule_list: advertisedCatalogOutputSchema("catalog_schedule_list"),
  catalog_section_schedule_list: advertisedCatalogOutputSchema(
    "catalog_section_schedule_list",
  ),
  catalog_section_exam_list: advertisedCatalogOutputSchema(
    "catalog_section_exam_list",
  ),
};
