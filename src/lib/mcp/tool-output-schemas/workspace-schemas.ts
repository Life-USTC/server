import { z } from "zod";
import { subscriptionKindSchema } from "@/features/subscriptions/lib/subscription-kind";
import { courseSchema } from "@/lib/api/schemas/academic-course-response-schemas";
import { subscribedExamSchema } from "@/lib/api/schemas/academic-exam-response-schemas";
import { campusSchema } from "@/lib/api/schemas/academic-location-response-schemas";
import { sectionBaseSchema } from "@/lib/api/schemas/academic-section-base-response-schemas";
import { departmentSchema } from "@/lib/api/schemas/academic-teacher-response-schemas";
import { homeworkItemSchema } from "@/lib/api/schemas/homeworks-response-schemas";
import {
  sectionCodeSemesterSchema,
  todoCountsSchema,
  todoItemSchema,
} from "@/lib/api/schemas/misc-response-schema-core";
import {
  scheduleTeacherParticipationSchema,
  subscribedScheduleEntrySchema,
} from "@/lib/api/schemas/schedule-response-schema-core";
import {
  uploadSummarySchema,
  uploadsListResponseSchema,
} from "@/lib/api/schemas/uploads-response-schemas";

import { exactSuccessOutput, objectOutputSchema } from "./builders";
import {
  compactCourseReferenceSchema,
  compactSectionIdentitySchema,
  compactSectionWithCampusDepartmentSchema,
  compactSemesterLabelSchema,
  compactSemesterSchema,
} from "./catalog-context-schemas";
import {
  compactCatalogTeacherSchema,
  compactExamBatchSchema,
  compactExamSchema,
  compactPersistedTeacherSchema,
  compactScheduleSchema,
  compactTeacherIdentitySchema,
  sectionCompactMcpSchema,
} from "./catalog-schemas";
import { compactHomeworkSchema } from "./community-schemas";

export const compactWorkspaceScheduleTeacherSchema =
  compactCatalogTeacherSchema;

const compactSubscriptionSectionSchema =
  compactSectionWithCampusDepartmentSchema.extend({
    teachers: z.array(compactPersistedTeacherSchema),
  });

export const compactLocalizedSubscriptionSectionSchema =
  compactSubscriptionSectionSchema.extend({
    teachers: z.array(compactTeacherIdentitySchema),
  });

export const persistedLocalizedLabelSchema = z.strictObject({
  id: z.number().int(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  namePrimary: z.string().optional(),
  nameSecondary: z.string().nullable().optional(),
});

export const subscriptionFullCourseSchema = courseSchema.extend({
  category: persistedLocalizedLabelSchema.nullable(),
  classType: persistedLocalizedLabelSchema.nullable(),
  classify: persistedLocalizedLabelSchema.nullable(),
  educationLevel: persistedLocalizedLabelSchema.nullable(),
  gradation: persistedLocalizedLabelSchema.nullable(),
  type: persistedLocalizedLabelSchema.nullable(),
});

export const subscriptionFullSectionSchema = sectionCompactMcpSchema;

export const compactTodoSchema = todoItemSchema.partial().strict();

export const compactWorkspaceHomeworkSchema = compactHomeworkSchema
  .omit({ createdBy: true, updatedBy: true, deletedBy: true })
  .extend({ section: compactSectionWithCampusDepartmentSchema });

export const workspaceHomeworkFullSectionSchema = sectionBaseSchema.extend({
  course: subscriptionFullCourseSchema,
  semester: compactSemesterSchema.nullable(),
  campus: campusSchema.nullable(),
  openDepartment: departmentSchema.nullable(),
  examMode: persistedLocalizedLabelSchema.nullable(),
  teachLanguage: persistedLocalizedLabelSchema.nullable(),
});

export const workspaceHomeworkFullSchema = homeworkItemSchema
  .omit({
    section: true,
    createdBy: true,
    updatedBy: true,
    deletedBy: true,
  })
  .extend({ section: workspaceHomeworkFullSectionSchema })
  .strict();

export const calendarSubscriptionBriefSchema = z.strictObject({
  userId: z.string(),
  sectionCount: z.number().int().nonnegative(),
  currentSemesterSectionCount: z.number().int().nonnegative(),
  note: z.string(),
});

export const calendarSectionSummarySchema = compactSectionIdentitySchema
  .pick({ id: true, jwId: true, code: true })
  .extend({
    kind: subscriptionKindSchema,
    course: compactCourseReferenceSchema.pick({
      jwId: true,
      code: true,
      namePrimary: true,
      nameSecondary: true,
    }),
    semester: compactSemesterLabelSchema.nullable(),
  });

export const calendarSubscriptionReadSchema =
  calendarSubscriptionBriefSchema.extend({
    currentSemesterSections: z.array(calendarSectionSummarySchema),
  });

export const fullSubscriptionWithKindSchema =
  subscriptionFullSectionSchema.extend({
    kind: subscriptionKindSchema,
  });
export const compactSubscriptionWithKindSchema =
  compactLocalizedSubscriptionSectionSchema.extend({
    kind: subscriptionKindSchema,
  });

export const fullCalendarSubscriptionMutationSchema =
  calendarSubscriptionBriefSchema.extend({
    sections: z.array(fullSubscriptionWithKindSchema),
  });

export const fullCalendarSubscriptionReadSchema =
  calendarSubscriptionReadSchema.extend({
    currentSemesterSections: z.array(fullSubscriptionWithKindSchema),
  });

export const importSemesterSummarySchema = sectionCodeSemesterSchema;

export const compactWorkspaceScheduleSchema = compactScheduleSchema.extend({
  section: compactSectionIdentitySchema,
  teachers: z.array(compactWorkspaceScheduleTeacherSchema),
  teacherParticipations: z.array(
    scheduleTeacherParticipationSchema.extend({
      teacher: compactWorkspaceScheduleTeacherSchema,
    }),
  ),
});

export const compactWorkspaceExamSchema = compactExamSchema.extend({
  section: compactSectionWithCampusDepartmentSchema,
  examBatch: compactExamBatchSchema.nullable(),
});

const subscriptionFailureSchema = z.strictObject({
  success: z.literal(false),
  error: z.string(),
  message: z.string(),
});

export function calendarFeedOutputSchema(subscriptionSchema: z.ZodType) {
  return z.union([
    exactSuccessOutput({ subscription: subscriptionSchema, hint: z.string() }),
    subscriptionFailureSchema,
  ]);
}

export function calendarMutationOutputSchema(subscriptionSchema: z.ZodType) {
  return z.strictObject({
    success: z.boolean(),
    action: z.string(),
    sectionJwId: z.number().int(),
    subscription: subscriptionSchema.nullable(),
  });
}

export function subscriptionImportOutputSchema(subscriptionSchema: z.ZodType) {
  return z.union([
    exactSuccessOutput({
      semester: importSemesterSummarySchema,
      matchedCodes: z.array(z.string()),
      unmatchedCodes: z.array(z.string()),
      addedCount: z.number().int().nonnegative(),
      alreadySubscribedCount: z.number().int().nonnegative(),
      subscription: subscriptionSchema.nullable(),
    }),
    subscriptionFailureSchema,
  ]);
}

export const subscribedScheduleEntryMcpSchema =
  subscribedScheduleEntrySchema.extend({
    section: subscribedScheduleEntrySchema.shape.section.extend({
      semester: compactSemesterSchema.nullable(),
    }),
  });
export const subscribedExamMcpSchema = subscribedExamSchema.extend({
  section: workspaceHomeworkFullSectionSchema,
});
export const todoListMcpSchema = objectOutputSchema({
  counts: todoCountsSchema,
  todos: z.array(compactTodoSchema),
});

export const uploadListMcpSchema = objectOutputSchema({
  data: z.array(uploadSummarySchema),
  pagination: uploadsListResponseSchema.shape.pagination,
  meta: uploadsListResponseSchema.shape.meta,
});
