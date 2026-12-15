import * as z from "zod";
import {
  classTypeSchema,
  courseCategorySchema,
  courseClassifySchema,
  courseGradationSchema,
  courseTypeSchema,
  educationLevelSchema,
  examModeSchema,
  teachLanguageSchema,
} from "@/features/catalog/lib/academic-course-response-schemas";
import {
  buildingSchema,
  campusSchema,
} from "@/lib/api/schemas/academic-location-response-schemas";
import { dateTimeSchema } from "@/lib/api/schemas/response-schema-primitives";

export const catalogSnapshotResponseSchema = z.strictObject({
  snapshot: z
    .strictObject({
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      generatedAt: dateTimeSchema,
      youngSyncedAt: dateTimeSchema.nullable(),
    })
    .nullable(),
});

export const metadataResponseSchema = z.strictObject({
  educationLevels: z.array(educationLevelSchema),
  courseCategories: z.array(courseCategorySchema),
  courseClassifies: z.array(courseClassifySchema),
  classTypes: z.array(classTypeSchema),
  courseTypes: z.array(courseTypeSchema),
  courseGradations: z.array(courseGradationSchema),
  examModes: z.array(examModeSchema),
  teachLanguages: z.array(teachLanguageSchema),
  campuses: z.array(
    campusSchema.extend({ buildings: z.array(buildingSchema) }),
  ),
});

export type MetadataResponseDto = z.output<typeof metadataResponseSchema>;
