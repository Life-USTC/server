import * as z from "zod";
import {
  CATALOG_ID_LIST_MAX_ITEMS,
  CATALOG_MAX_ID,
  CATALOG_TEXT_FILTER_MAX_LENGTH,
} from "./catalog-list-query";

const text = z
  .string()
  .trim()
  .min(1)
  .max(CATALOG_TEXT_FILTER_MAX_LENGTH)
  .optional();
const number = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .transform(Number),
  ])
  .pipe(z.number().min(0).max(CATALOG_MAX_ID));
export const catalogId = z.number().int().positive().max(CATALOG_MAX_ID);
export const catalogIds = z.array(catalogId).max(CATALOG_ID_LIST_MAX_ITEMS);
export const catalogIdCsv = z
  .string()
  .trim()
  .regex(/^\d+(?:\s*,\s*\d+)*$/)
  .transform((value) => value.split(",").map(Number))
  .pipe(catalogIds);
const ids = z.union([catalogIds.min(1), catalogIdCsv]).optional();
const operator = z
  .enum(["eq", "ne", "gt", "gte", "lt", "lte", "between"])
  .optional();
const count = number.pipe(z.number().int());
export const courseAdvancedFilters = z.object({
  name: text,
  code: text,
  categoryIds: ids,
  classTypeIds: ids,
  educationLevelIds: ids,
});
export const teacherAdvancedFilters = z.object({
  name: text,
  code: text,
  email: text,
  departmentIds: ids,
  teacherTitleIds: ids,
  teacherTitleId: z
    .union([
      catalogId,
      z.string().trim().regex(/^\d+$/).transform(Number).pipe(catalogId),
    ])
    .optional(),
  sectionCount: count.optional(),
  sectionCountOp: operator,
  sectionCountMax: count.optional(),
});
export const sectionAdvancedFilters = z.object({
  courseName: text,
  courseCode: text,
  sectionCode: text,
  teacher: text,
  categoryIds: ids,
  classTypeIds: ids,
  educationLevelIds: ids,
  semesterIds: ids,
  campusIds: ids,
  departmentIds: ids,
  credits: number.optional(),
  creditsOp: operator,
  creditsMax: number.optional(),
  stdCount: count.optional(),
  stdCountOp: operator,
  stdCountMax: count.optional(),
  limitCount: count.optional(),
  limitCountOp: operator,
  limitCountMax: count.optional(),
  teacherCount: count.optional(),
  teacherCountOp: operator,
  teacherCountMax: count.optional(),
  sort: z
    .enum([
      "campus",
      "capacity",
      "code",
      "course",
      "credits",
      "semester",
      "teacher",
    ])
    .optional(),
  order: z.enum(["asc", "desc"]).optional(),
});

export function validateNumericFilters(
  value: Record<string, unknown>,
  ctx: z.RefinementCtx,
) {
  for (const key of [
    "credits",
    "stdCount",
    "limitCount",
    "teacherCount",
    "sectionCount",
  ]) {
    if (value[`${key}Op`] !== undefined && value[key] === undefined)
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is required with an operator`,
      });
    if (
      value[`${key}Op`] === "between" &&
      (value[`${key}Max`] === undefined ||
        Number(value[`${key}Max`]) < Number(value[key]))
    )
      ctx.addIssue({
        code: "custom",
        path: [`${key}Max`],
        message: `${key}Max must be at least ${key}`,
      });
    if (value[`${key}Max`] !== undefined && value[`${key}Op`] !== "between")
      ctx.addIssue({
        code: "custom",
        path: [`${key}Op`],
        message: "A maximum requires the between operator",
      });
  }
}

export const catalogAdvancedSchemas = {
  courses: courseAdvancedFilters,
  teachers: teacherAdvancedFilters.superRefine(validateNumericFilters),
  sections: sectionAdvancedFilters.superRefine(validateNumericFilters),
};
