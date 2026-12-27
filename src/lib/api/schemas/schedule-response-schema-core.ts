import * as z from "zod";
import { localizedNameFields } from "./academic-course-response-schemas";
import {
  buildingSchema,
  campusSchema,
  roomSchema,
  roomTypeSchema,
} from "./academic-location-response-schemas";
import {
  scheduleBaseSchema,
  scheduleGroupSchema,
} from "./academic-schedule-response-schemas";
import { sectionCourseSemesterSchema } from "./academic-section-context-response-schema";
import { sectionPublicContextSchema } from "./academic-section-list-response-schemas";
import {
  departmentSummarySchema,
  teacherTitleSchema,
} from "./academic-teacher-response-schemas";
import { createPaginatedSchema } from "./response-schema-primitives";

export const scheduleBuildingSchema = buildingSchema.extend({
  campus: campusSchema.nullable(),
});

export const scheduleRoomSchema = roomSchema.extend({
  building: scheduleBuildingSchema.nullable(),
  roomType: roomTypeSchema.nullable(),
});

export const scheduleTeacherSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  personId: z.number().int().nullable(),
  code: z.string().nullable(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  ...localizedNameFields,
  department: departmentSummarySchema.nullable(),
});

export const scheduleTeacherParticipationSchema = z.strictObject({
  teacher: scheduleTeacherSchema,
  periods: z.number().nullable(),
  exerciseClass: z.boolean().nullable(),
});

export const workspaceScheduleTeacherSchema = scheduleTeacherSchema.extend({
  teacherTitle: teacherTitleSchema.nullable(),
  _count: z.strictObject({ sections: z.number().int() }),
});

export const sectionScheduleEntrySchema = scheduleBaseSchema.extend({
  room: scheduleRoomSchema.nullable(),
  teachers: z.array(scheduleTeacherSchema),
  teacherParticipations: z.array(scheduleTeacherParticipationSchema),
  scheduleGroup: scheduleGroupSchema,
});

export const scheduleEntrySchema = sectionScheduleEntrySchema.extend({
  section: sectionCourseSemesterSchema,
});

export const sectionScheduleWithContextSchema =
  sectionScheduleEntrySchema.extend({
    section: sectionPublicContextSchema,
  });

export const sectionSchedulesResponseSchema = z.array(
  sectionScheduleEntrySchema,
);

export const paginatedSectionSchedulesResponseSchema = createPaginatedSchema(
  sectionScheduleEntrySchema,
);

export const scheduleGroupWithSchedulesSchema = scheduleGroupSchema.extend({
  schedules: z.array(scheduleBaseSchema),
});

export const scheduleGroupsResponseSchema = z.array(
  scheduleGroupWithSchedulesSchema,
);

export const paginatedScheduleResponseSchema =
  createPaginatedSchema(scheduleEntrySchema);

export const subscribedScheduleEntrySchema = scheduleEntrySchema.extend({
  teachers: z.array(workspaceScheduleTeacherSchema),
  teacherParticipations: z.array(
    scheduleTeacherParticipationSchema.extend({
      teacher: workspaceScheduleTeacherSchema,
    }),
  ),
});

export const subscribedSchedulesResponseSchema = z.strictObject({
  schedules: z.array(subscribedScheduleEntrySchema),
});

export type ScheduleEntryDto = z.output<typeof scheduleEntrySchema>;
export type SectionScheduleEntryDto = z.output<
  typeof sectionScheduleEntrySchema
>;
export type SectionScheduleWithContextDto = z.output<
  typeof sectionScheduleWithContextSchema
>;
