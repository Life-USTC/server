import * as z from "zod";
import { sectionCourseSemesterSchema } from "./academic-section-context-response-schema";
import { publicUserIdentitySchema } from "./public-user-identity-schema";
import { dateTimeSchema } from "./response-schema-primitives";
import { homeworkAuditActionSchema } from "./shared-enum-schemas";

export const homeworkUserSummarySchema = publicUserIdentitySchema;

export const homeworkDescriptionSchema = z.strictObject({
  id: z.string(),
  content: z.string(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
  lastEditedAt: dateTimeSchema.nullable(),
  lastEditedById: z.string().nullable(),
  sectionId: z.number().int().nullable(),
  courseId: z.number().int().nullable(),
  teacherId: z.number().int().nullable(),
  homeworkId: z.string().nullable(),
});

export const homeworkItemSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  isMajor: z.boolean(),
  requiresTeam: z.boolean(),
  completionRequired: z.boolean(),
  publishedAt: dateTimeSchema.nullable(),
  submissionStartAt: dateTimeSchema.nullable(),
  submissionDueAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
  deletedAt: dateTimeSchema.nullable(),
  sectionId: z.number().int(),
  createdById: z.string().nullable(),
  updatedById: z.string().nullable(),
  deletedById: z.string().nullable(),
  section: sectionCourseSemesterSchema,
  description: homeworkDescriptionSchema.nullable(),
  createdBy: homeworkUserSummarySchema.nullable(),
  updatedBy: homeworkUserSummarySchema.nullable(),
  deletedBy: homeworkUserSummarySchema.nullable(),
  completion: z
    .strictObject({
      completedAt: dateTimeSchema,
    })
    .nullable(),
  commentCount: z.number().int().nonnegative(),
});

const homeworkAuditLogSchema = z.strictObject({
  id: z.string(),
  action: homeworkAuditActionSchema,
  titleSnapshot: z.string().nullable(),
  createdAt: dateTimeSchema,
  sectionId: z.number().int(),
  homeworkId: z.string().nullable(),
  actorId: z.string().nullable(),
  actor: homeworkUserSummarySchema.nullable(),
});

export const homeworkAuditListResponseSchema = z.strictObject({
  auditLogs: z.array(homeworkAuditLogSchema),
});

export const homeworkCreateResponseSchema = z.strictObject({
  id: z.string(),
  homework: homeworkItemSchema,
});

export const homeworkUpdateResponseSchema = z.strictObject({
  success: z.boolean(),
  homework: homeworkItemSchema,
});

export const homeworkCompletionResponseSchema = z.strictObject({
  completed: z.boolean(),
  completedAt: dateTimeSchema.nullable(),
});
