import * as z from "zod/mini";

const lessonRow = z.tuple([
  z.nullable(z.string()), // Room code
  z.string(), // Start time
  z.string(), // End time
  z.string(), // Chinese course name
  z.string(), // Section code
  z.number(), // Public section ID
  z.number(), // Schedule ID
  z.nullable(z.string()), // Catalog room name
  z.optional(z.string()), // English course name
]);

export const lessonRows = z.array(lessonRow);
export type LessonRow = z.infer<typeof lessonRow>;
