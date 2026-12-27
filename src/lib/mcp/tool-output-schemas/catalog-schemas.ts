import { z } from "zod";
import {
  courseBaseSchema,
  courseSchema,
} from "@/lib/api/schemas/academic-course-response-schemas";
import {
  examBatchSchema,
  examRoomSchema,
  examSchema,
} from "@/lib/api/schemas/academic-exam-response-schemas";
import {
  paginatedCourseResponseSchema,
  paginatedSectionResponseSchema,
  paginatedSemesterResponseSchema,
  paginatedTeacherResponseSchema,
} from "@/lib/api/schemas/academic-paginated-response-schemas";
import { sectionBaseSchema } from "@/lib/api/schemas/academic-section-base-response-schemas";
import {
  courseDetailSchema,
  courseDetailSectionSchema,
  sectionCompactSchema,
  sectionDetailSchema,
  sectionSummarySchema,
  teacherDetailSchema,
  teacherDetailSectionSchema,
} from "@/lib/api/schemas/academic-section-response-schemas";
import {
  teacherListSchema,
  teacherPublicIdentitySchema,
  teacherTitleSchema,
} from "@/lib/api/schemas/academic-teacher-response-schemas";
import {
  paginatedScheduleResponseSchema,
  scheduleBuildingSchema,
  scheduleEntrySchema,
  scheduleRoomSchema,
  scheduleTeacherParticipationSchema,
  scheduleTeacherSchema,
} from "@/lib/api/schemas/schedule-response-schema-core";

import {
  exactFailureOutputSchema,
  exactSuccessOutput,
  objectOutputSchema,
} from "./builders";
import {
  compactCampusSchema,
  compactCourseReferenceSchema,
  compactCourseSchema,
  compactDepartmentSchema,
  compactSectionIdentitySchema,
  compactSectionWithCampusDepartmentSchema,
  compactSemesterLabelSchema,
  compactSemesterReferenceSchema,
  compactSemesterSchema,
} from "./catalog-context-schemas";

export const compactTeacherTitleSchema = teacherTitleSchema
  .pick({
    id: true,
    nameCn: true,
    nameEn: true,
    namePrimary: true,
    nameSecondary: true,
  })
  .strict();

export const compactTeacherIdentitySchema =
  teacherPublicIdentitySchema.strict();

export const compactScheduleTeacherSchema = scheduleTeacherSchema
  .pick({
    id: true,
    jwId: true,
    personId: true,
    code: true,
    nameCn: true,
    nameEn: true,
    namePrimary: true,
    nameSecondary: true,
  })
  .extend({ department: compactDepartmentSchema.nullable() })
  .strict();

export const compactCatalogTeacherSchema = teacherListSchema
  .pick({
    id: true,
    jwId: true,
    personId: true,
    code: true,
    nameCn: true,
    nameEn: true,
    namePrimary: true,
    nameSecondary: true,
    _count: true,
  })
  .extend({
    department: compactDepartmentSchema.nullable(),
    teacherTitle: compactTeacherTitleSchema.nullable(),
  })
  .strict();

export const compactPersistedTeacherSchema = z.strictObject({
  id: z.number().int(),
  personId: z.number().int().nullable(),
  code: z.string().nullable(),
  jwId: z.number().int(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
});

export const compactTeacherReferenceSchema =
  compactScheduleTeacherSchema.extend({
    teacherTitle: compactTeacherTitleSchema.nullable(),
  });

export const compactSectionContextSchema = compactSectionIdentitySchema
  .pick({ id: true, jwId: true, code: true })
  .extend({
    course: compactCourseReferenceSchema,
    semester: compactSemesterReferenceSchema.nullable(),
  });

export const compactSectionFullSchema = compactSectionIdentitySchema.extend({
  campus: compactCampusSchema.nullable().optional(),
  openDepartment: compactDepartmentSchema.nullable().optional(),
  teachers: z.array(compactTeacherIdentitySchema).optional(),
});

export const compactSectionSchema = z.union([
  compactSectionContextSchema,
  compactSectionFullSchema,
]);

export const compactScheduleSchema = scheduleEntrySchema
  .pick({
    id: true,
    periods: true,
    date: true,
    weekday: true,
    startTime: true,
    endTime: true,
    weekIndex: true,
    customPlace: true,
    startUnit: true,
    endUnit: true,
  })
  .extend({
    section: compactSectionSchema.optional(),
    teachers: z.array(compactScheduleTeacherSchema),
    teacherParticipations: z.array(
      scheduleTeacherParticipationSchema.extend({
        teacher: compactScheduleTeacherSchema,
      }),
    ),
    room: scheduleRoomSchema
      .pick({
        id: true,
        jwId: true,
        namePrimary: true,
        nameSecondary: true,
      })
      .extend({
        building: scheduleBuildingSchema
          .pick({
            id: true,
            jwId: true,
            namePrimary: true,
            nameSecondary: true,
          })
          .extend({ campus: compactCampusSchema.nullable().optional() })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const compactExamBatchSchema = examBatchSchema
  .pick({ id: true, namePrimary: true, nameSecondary: true })
  .strict();

export const compactExamSchema = examSchema
  .pick({
    id: true,
    jwId: true,
    examDate: true,
    startTime: true,
    endTime: true,
    examType: true,
    examMode: true,
    examTakeCount: true,
    examRooms: true,
  })
  .extend({
    section: compactSectionSchema.optional(),
    examBatch: compactExamBatchSchema.nullable().optional(),
    examRooms: z.array(examRoomSchema.omit({ examId: true })),
  })
  .strict();

const localizedNameAliases = {
  namePrimary: true,
  nameSecondary: true,
} as const;

export const compactSectionSummarySchema = compactSectionIdentitySchema.extend({
  course: compactCourseSchema.omit(localizedNameAliases),
  semester: compactSemesterLabelSchema.nullable(),
  campus: compactCampusSchema
    .omit({ latitude: true, longitude: true, ...localizedNameAliases })
    .nullable(),
  teachers: z.array(compactPersistedTeacherSchema),
});

export const compactSectionDetailSchema =
  compactSectionWithCampusDepartmentSchema.extend({
    teachers: z.array(compactTeacherReferenceSchema),
  });

export const compactMatchSectionSchema =
  compactSectionWithCampusDepartmentSchema.extend({
    teachers: z.array(compactTeacherIdentitySchema),
  });

export const compactTeacherDetailSchema = compactCatalogTeacherSchema.extend({
  sections: z.array(compactSectionIdentitySchema),
});

export const compactPublicScheduleSchema = compactScheduleSchema.extend({
  section: compactSectionIdentitySchema,
});

export const compactScopedScheduleSchema = compactScheduleSchema.omit({
  section: true,
});

export const fullCatalogExamSchema = examSchema.extend({
  section: sectionBaseSchema.extend({ course: courseBaseSchema }),
});

export const paginatedCourseDefaultMcpSchema = exactSuccessOutput({
  data: z.array(compactCourseSchema),
  pagination: paginatedCourseResponseSchema.shape.pagination,
});
export const paginatedCourseFullMcpSchema = exactSuccessOutput({
  data: z.array(courseSchema),
  pagination: paginatedCourseResponseSchema.shape.pagination,
});
export const paginatedSectionDefaultMcpSchema = exactSuccessOutput({
  data: z.array(compactSectionSummarySchema),
  pagination: paginatedSectionResponseSchema.shape.pagination,
});
export const paginatedSectionFullMcpSchema = exactSuccessOutput({
  data: z.array(sectionSummarySchema),
  pagination: paginatedSectionResponseSchema.shape.pagination,
});
export const paginatedTeacherDefaultMcpSchema = exactSuccessOutput({
  data: z.array(compactCatalogTeacherSchema),
  pagination: paginatedTeacherResponseSchema.shape.pagination,
});
export const paginatedTeacherFullMcpSchema = exactSuccessOutput({
  data: z.array(teacherListSchema),
  pagination: paginatedTeacherResponseSchema.shape.pagination,
});
export const paginatedScheduleDefaultMcpSchema = exactSuccessOutput({
  data: z.array(compactPublicScheduleSchema),
  pagination: paginatedScheduleResponseSchema.shape.pagination,
});
export const paginatedScheduleFullMcpSchema = exactSuccessOutput({
  data: z.array(scheduleEntrySchema),
  pagination: paginatedScheduleResponseSchema.shape.pagination,
});

const compactExamSectionSchema = compactSectionIdentitySchema.omit({
  semester: true,
});

export const compactCatalogExamSchema = compactExamSchema.extend({
  section: compactExamSectionSchema,
  examBatch: compactExamBatchSchema.nullable(),
});

export const sectionContextFullSchema = compactSectionContextSchema;

export const sectionGetDefaultSchema = z.union([
  exactSuccessOutput({
    found: z.literal(true),
    section: compactSectionDetailSchema,
  }),
  exactFailureOutputSchema,
]);
export const sectionGetFullSchema = z.union([
  exactSuccessOutput({
    found: z.literal(true),
    section: sectionDetailSchema,
  }),
  exactFailureOutputSchema,
]);

export function sectionCalendarFeedOutputSchema(sectionSchema: z.ZodType) {
  const feedLocationShape = {
    calendarPath: z.string(),
    calendarUrl: z.string(),
    success: z.literal(true),
  };
  return z.union([
    z.strictObject({
      found: z.literal(true),
      section: sectionSchema,
      ...feedLocationShape,
    }),
    z.strictObject({
      ...feedLocationShape,
      success: z.literal(false),
      error: z.string(),
      message: z.string(),
      found: z.literal(false),
      section: z.null(),
    }),
  ]);
}

export const courseDetailSectionMcpSchema = courseDetailSectionSchema.extend({
  semester: compactSemesterSchema.nullable(),
});
export const courseDetailMcpSchema = courseDetailSchema.extend({
  sections: z.array(courseDetailSectionMcpSchema),
});
export const sectionDetailMcpSchema = sectionDetailSchema.extend({
  semester: compactSemesterSchema.nullable(),
});
export const teacherDetailSectionMcpSchema = teacherDetailSectionSchema.extend({
  semester: compactSemesterSchema.nullable(),
});
export const teacherDetailMcpSchema = teacherDetailSchema.extend({
  sections: z.array(teacherDetailSectionMcpSchema),
});
export const scheduleEntryMcpSchema = scheduleEntrySchema.extend({
  section: scheduleEntrySchema.shape.section.extend({
    semester: compactSemesterSchema.nullable(),
  }),
});
export const sectionCompactMcpSchema = sectionCompactSchema.extend({
  semester: compactSemesterSchema.nullable(),
});

export const paginatedSemesterMcpSchema = objectOutputSchema({
  data: z.array(compactSemesterSchema),
  pagination: paginatedSemesterResponseSchema.shape.pagination,
});
