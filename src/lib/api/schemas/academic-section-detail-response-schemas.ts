import * as z from "zod";
import { officialAcademicProfileSchema } from "@/features/catalog/lib/official-academic-profile";
import {
  courseSchema,
  examModeSchema,
  teachLanguageSchema,
} from "./academic-course-response-schemas";
import {
  campusSchema,
  roomSchema,
  roomTypeSchema,
} from "./academic-location-response-schemas";
import {
  adminClassSchema,
  sectionBaseSchema,
  semesterSchema,
} from "./academic-section-base-response-schemas";
import {
  departmentSchema,
  teacherPublicReferenceSchema,
} from "./academic-teacher-response-schemas";

export {
  examBatchSchema,
  examRoomSchema,
  examSchema,
} from "./academic-exam-response-schemas";

import { examSchema } from "./academic-exam-response-schemas";
import {
  scheduleBaseSchema,
  scheduleGroupSchema,
} from "./academic-schedule-response-schemas";

export {
  scheduleBaseSchema,
  scheduleGroupSchema,
} from "./academic-schedule-response-schemas";

import { teacherAssignmentSchema } from "./academic-teacher-assignment-response-schemas";

export {
  teacherAssignmentBaseSchema,
  teacherAssignmentSchema,
} from "./academic-teacher-assignment-response-schemas";

const sectionMeetingSchema = scheduleBaseSchema.extend({
  room: roomSchema
    .pick({
      id: true,
      jwId: true,
      code: true,
      nameCn: true,
      nameEn: true,
      namePrimary: true,
      nameSecondary: true,
    })
    .nullable()
    .optional(),
});

export const sectionDetailSchema = sectionBaseSchema.extend({
  officialProfile: officialAcademicProfileSchema.nullable().optional(),
  course: courseSchema,
  semester: semesterSchema.nullable(),
  campus: campusSchema.nullable(),
  openDepartment: departmentSchema.nullable(),
  examMode: examModeSchema.nullable(),
  teachLanguage: teachLanguageSchema.nullable(),
  roomType: roomTypeSchema.nullable(),
  schedules: z.array(sectionMeetingSchema),
  scheduleGroups: z.array(scheduleGroupSchema),
  teachers: z.array(teacherPublicReferenceSchema),
  teacherAssignments: z.array(teacherAssignmentSchema),
  exams: z.array(examSchema),
  adminClasses: z.array(adminClassSchema),
});

export type SectionDetailDto = z.output<typeof sectionDetailSchema>;
