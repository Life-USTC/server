/** Catalog-owned course/category OpenAPI response DTO schemas. */
import * as z from "zod";

export const localizedNameFields = {
  namePrimary: z.string(),
  nameSecondary: z.string().nullable(),
};

const namedCatalogValue = z.strictObject({
  id: z.number().int(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  ...localizedNameFields,
});

export {
  namedCatalogValue as classTypeSchema,
  namedCatalogValue as courseCategorySchema,
  namedCatalogValue as courseClassifySchema,
  namedCatalogValue as courseGradationSchema,
  namedCatalogValue as courseTypeSchema,
  namedCatalogValue as educationLevelSchema,
  namedCatalogValue as examModeSchema,
  namedCatalogValue as teachLanguageSchema,
};

export const courseBaseSchema = z.strictObject({
  id: z.number().int(),
  jwId: z.number().int(),
  code: z.string(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  categoryId: z.number().int().nullable(),
  classTypeId: z.number().int().nullable(),
  classifyId: z.number().int().nullable(),
  educationLevelId: z.number().int().nullable(),
  gradationId: z.number().int().nullable(),
  typeId: z.number().int().nullable(),
  ...localizedNameFields,
});

export const courseSchema = courseBaseSchema.extend({
  category: namedCatalogValue.nullable(),
  classType: namedCatalogValue.nullable(),
  classify: namedCatalogValue.nullable(),
  educationLevel: namedCatalogValue.nullable(),
  gradation: namedCatalogValue.nullable(),
  type: namedCatalogValue.nullable(),
});

export const localizedCourseBaseSchema = courseBaseSchema;

export type CourseDto = z.output<typeof courseSchema>;
