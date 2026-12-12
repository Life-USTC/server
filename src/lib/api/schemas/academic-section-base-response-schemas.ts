import * as z from "zod";
import { catalogClassNameSchema } from "@/features/catalog/lib/academic-source-metadata-schemas";
import {
  campusCalendarDateSchema,
  dateTimeSchema,
} from "./response-schema-primitives";

export const semesterSchema = z
  .strictObject({
    id: z.number().int(),
    jwId: z.number().int(),
    nameCn: z.string(),
    code: z.string(),
    startDate: campusCalendarDateSchema.nullable(),
    endDate: campusCalendarDateSchema.nullable(),
  })
  .meta({ id: "semesterSchema", outputId: "semesterSchema" });

export const adminClassSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  code: z.string().nullable(),
  grade: z.string().nullable(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  stdCount: z.number().int().nullable(),
  planCount: z.number().int().nullable(),
  enabled: z.boolean().nullable(),
  abbrZh: z.string().nullable(),
  abbrEn: z.string().nullable(),
});

export const sectionBaseSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  retiredAt: dateTimeSchema.nullable(),
  code: z.string(),
  bizTypeId: z.number().int().nullable(),
  credits: z.number().nullable(),
  period: z.number().int().nullable(),
  requiredWeeks: z.number().int().nullable(),
  catalogAdminClasses: z.array(catalogClassNameSchema).nullable(),
  periodsPerWeek: z.number().nullable(),
  timesPerWeek: z.number().int().nullable(),
  stdCount: z.number().int().nullable(),
  limitCount: z.number().int().nullable(),
  graduateAndPostgraduate: z.boolean().nullable(),
  dateTimePlaceText: z.string().nullable(),
  dateTimePlacePersonText: z.array(z.string()).nullable(),
  actualPeriods: z.number().nullable(),
  theoryPeriods: z.number().nullable(),
  practicePeriods: z.number().nullable(),
  experimentPeriods: z.number().nullable(),
  machinePeriods: z.number().nullable(),
  designPeriods: z.number().nullable(),
  testPeriods: z.number().nullable(),
  scheduleState: z.string().nullable(),
  suggestScheduleWeeks: z.array(z.number().int()).nullable(),
  suggestScheduleWeekInfo: z.string().nullable(),
  scheduleJsonParams: z.array(z.json()).nullable(),
  selectedStdCount: z.number().int().nullable(),
  remark: z.string().nullable(),
  scheduleRemark: z.string().nullable(),
  courseId: z.number().int(),
  semesterId: z.number().int().nullable(),
  campusId: z.number().int().nullable(),
  examModeId: z.number().int().nullable(),
  openDepartmentId: z.number().int().nullable(),
  teachLanguageId: z.number().int().nullable(),
  roomTypeId: z.number().int().nullable(),
});
