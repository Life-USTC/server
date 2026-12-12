import * as z from "zod";
import {
  campusCalendarDateSchema,
  campusClockSchema,
} from "./response-schema-primitives";

export const scheduleBaseSchema = z.strictObject({
  id: z.number().int(),
  periods: z.number(),
  date: campusCalendarDateSchema.nullable(),
  weekday: z.number().int(),
  startTime: campusClockSchema,
  endTime: campusClockSchema,
  experiment: z.string().nullable(),
  customPlace: z.string().nullable(),
  lessonType: z.string().nullable(),
  weekIndex: z.number().int(),
  exerciseClass: z.boolean().nullable(),
  startUnit: z.number().int(),
  endUnit: z.number().int(),
  roomId: z.number().int().nullable(),
  sectionId: z.number().int(),
  scheduleGroupId: z.number().int(),
});

export const scheduleGroupSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  no: z.number().int(),
  limitCount: z.number().int(),
  stdCount: z.number().int(),
  actualPeriods: z.number(),
  isDefault: z.boolean(),
  sectionId: z.number().int(),
});
