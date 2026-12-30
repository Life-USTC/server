import { z } from "zod";
import { sectionPublicContextSchema } from "@/lib/api/schemas/academic-section-list-response-schemas";
import {
  homeworkDescriptionSchema,
  homeworkItemSchema,
} from "@/lib/api/schemas/homeworks-response-schemas";
import { publicUserIdentitySchema as compactUserSchema } from "@/lib/api/schemas/public-user-identity-schema";
import { dateTimeSchema } from "@/lib/api/schemas/response-schema-primitives";
import { exactFailureOutputSchema, exactSuccessOutput } from "./builders";
import {
  compactSectionIdentitySchema,
  compactSemesterSchema,
} from "./catalog-context-schemas";

export const publicProfileFullUserSchema = compactUserSchema.extend({
  createdAt: dateTimeSchema,
  _count: z.strictObject({
    comments: z.number().int().nonnegative(),
    homeworksCreated: z.number().int().nonnegative(),
    uploads: z.number().int().nonnegative(),
  }),
});

export const contributionWeeksSchema = z.array(
  z.array(
    z.strictObject({
      date: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
);

const compactHomeworkDescriptionSchema = homeworkDescriptionSchema.pick({
  id: true,
  content: true,
  lastEditedAt: true,
  lastEditedById: true,
});

export const compactHomeworkSchema = homeworkItemSchema
  .omit({ createdById: true, updatedById: true, deletedById: true })
  .extend({
    description: compactHomeworkDescriptionSchema.nullable(),
    section: compactSectionIdentitySchema,
  });

export const homeworkItemFullMcpSchema = homeworkItemSchema
  .extend({
    section: homeworkItemSchema.shape.section.extend({
      semester: compactSemesterSchema.nullable(),
    }),
  })
  .strict();

export const compactSectionHomeworkItemSchema = compactHomeworkSchema.omit({
  section: true,
  description: true,
  createdBy: true,
  updatedBy: true,
  deletedBy: true,
});

export const sectionHomeworkNotFoundSchema = z.strictObject({
  success: z.literal(false),
  error: z.string(),
  found: z.literal(false),
  message: z.string(),
  hint: z.string(),
});

export const sectionHomeworkListDefaultSchema = z.union([
  z.strictObject({
    success: z.literal(true),
    found: z.literal(true),
    section: sectionPublicContextSchema,
    homeworks: z.array(compactSectionHomeworkItemSchema),
  }),
  sectionHomeworkNotFoundSchema,
]);

export const sectionHomeworkListFullSchema = sectionHomeworkListDefaultSchema;

export const homeworkMutationFailureSchema = z.union([
  z.strictObject({
    success: z.literal(false),
    error: z.string(),
    message: z.string(),
  }),
  z.strictObject({
    success: z.literal(false),
    error: z.string(),
    message: z.string(),
    reason: z.string().nullable(),
  }),
  exactFailureOutputSchema,
]);

export const homeworkCreateDefaultSchema = z.union([
  exactSuccessOutput({ id: z.string(), homework: compactHomeworkSchema }),
  homeworkMutationFailureSchema,
]);
export const homeworkCreateFullSchema = z.union([
  exactSuccessOutput({ id: z.string(), homework: homeworkItemFullMcpSchema }),
  homeworkMutationFailureSchema,
]);
export const homeworkUpdateDefaultSchema = z.union([
  exactSuccessOutput({ homework: compactHomeworkSchema }),
  homeworkMutationFailureSchema,
]);
export const homeworkUpdateFullSchema = z.union([
  exactSuccessOutput({ homework: homeworkItemFullMcpSchema }),
  homeworkMutationFailureSchema,
]);

export function publicProfileOutputSchema(userSchema: z.ZodType) {
  return z.union([
    exactSuccessOutput({
      found: z.literal(true),
      user: userSchema,
      weeks: contributionWeeksSchema,
      totalContributions: z.number().int().nonnegative(),
    }),
    z.strictObject({
      success: z.literal(false),
      found: z.literal(false),
      error: z.literal("not_found"),
      message: z.string(),
    }),
  ]);
}
