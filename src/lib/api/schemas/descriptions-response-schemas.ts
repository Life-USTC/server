import * as z from "zod";
import { publicUserIdentitySchema } from "./public-user-identity-schema";
import { dateTimeSchema } from "./response-schema-primitives";

const descriptionEditorSchema = publicUserIdentitySchema.strip().nullable();

const descriptionBaseSchema = z.object({
  id: z.string(),
  content: z.string(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
  lastEditedAt: dateTimeSchema.nullable(),
  lastEditedById: z.string().nullable(),
  sectionId: z.number().int().nullable(),
  courseId: z.number().int().nullable(),
  teacherId: z.number().int().nullable(),
  homeworkId: z.string().nullable(),
});

const descriptionEditBaseSchema = z.object({
  id: z.string(),
  descriptionId: z.string(),
  editorId: z.string().nullable(),
  previousContent: z.string().nullable(),
  nextContent: z.string(),
  createdAt: dateTimeSchema,
});

export const descriptionHistoryEntrySchema = descriptionEditBaseSchema
  .pick({
    id: true,
    createdAt: true,
    previousContent: true,
    nextContent: true,
  })
  .extend({
    editor: descriptionEditorSchema,
  });

export const descriptionDetailSchema = descriptionBaseSchema
  .pick({ id: true, content: true, updatedAt: true, lastEditedAt: true })
  .extend({
    id: z.string().nullable(),
    updatedAt: dateTimeSchema.nullable(),
    renderedHtml: z.string(),
    lastEditedBy: descriptionEditorSchema,
  });
