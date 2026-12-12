import * as z from "zod";
import { examMonitorSchema } from "@/features/catalog/lib/academic-source-metadata-schemas";
import {
  localizedCourseBaseSchema,
  localizedNameFields,
} from "./academic-course-response-schemas";
import {
  sectionBaseSchema,
  semesterSchema,
} from "./academic-section-base-response-schemas";
import { campusCalendarDateSchema } from "./response-schema-primitives";

export const examRoomSchema = z.strictObject({
  id: z.number().int(),
  room: z.string(),
  count: z.number().int(),
  examId: z.number().int(),
});

export const examBatchSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  ...localizedNameFields,
});

export const examSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  examType: z.number().int().nullable(),
  startTime: z.number().int().nullable(),
  endTime: z.number().int().nullable(),
  examDate: campusCalendarDateSchema.nullable(),
  examTakeCount: z.number().int().nullable(),
  examMode: z.string().nullable(),
  grades: z.string().nullable(),
  adminClassNames: z.string().nullable(),
  monitors: z.array(examMonitorSchema).nullable(),
  examBatchId: z.number().int().nullable(),
  sectionId: z.number().int(),
  examBatch: examBatchSchema.nullable(),
  examRooms: z.array(examRoomSchema),
});

export const subscribedExamSchema = examSchema.extend({
  section: sectionBaseSchema.extend({
    course: localizedCourseBaseSchema,
    semester: semesterSchema.nullable(),
  }),
});
