import { z } from "zod";

export type OutputShape = Record<string, z.ZodType>;

export type McpToolOutputSchema = z.ZodType;

export const COMMON_OUTPUT_SHAPE = {
  success: z.boolean(),
  found: z.boolean().optional(),
  error: z.string().optional(),
  message: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  hint: z.string().optional(),
  result: z.json().optional(),
} satisfies OutputShape;

function optionalizeShape(shape: OutputShape) {
  return Object.fromEntries(
    Object.entries(shape).map(([key, schema]) => [key, schema.optional()]),
  ) as OutputShape;
}

export function objectOutputSchema(shape: OutputShape) {
  return z
    .object({
      ...optionalizeShape(shape),
      ...COMMON_OUTPUT_SHAPE,
    })
    .strict()
    .describe("Canonical object returned in structuredContent.");
}

export function objectOutputSchemaFromApi(schema: { shape: OutputShape }) {
  return objectOutputSchema(schema.shape);
}

export function exactSuccessOutput(shape: OutputShape) {
  return z.strictObject({ success: z.literal(true), ...shape });
}

export const exactFailureOutputSchema = z.strictObject({
  success: z.literal(false),
  error: z.string(),
  found: z.literal(false).optional(),
  message: z.string(),
  hint: z.string().optional(),
});
