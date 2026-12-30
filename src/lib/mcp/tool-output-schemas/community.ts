import { z } from "zod";
import { DESCRIPTION_TARGET_TYPES } from "@/features/descriptions/lib/description-target-types";
import { sectionPublicContextSchema } from "@/lib/api/schemas/academic-section-list-response-schemas";
import { commentNodeBaseSchema } from "@/lib/api/schemas/comment-node-response-schema";
import {
  commentRepliesResponseSchema,
  commentsListResponseSchema,
  commentThreadResponseSchema,
} from "@/lib/api/schemas/comments-response-schemas";
import {
  descriptionDetailSchema,
  descriptionHistoryEntrySchema,
} from "@/lib/api/schemas/descriptions-response-schemas";
import {
  successResponseSchema,
  viewerContextSchema,
} from "@/lib/api/schemas/misc-response-schema-core";
import { publicUserIdentitySchema as compactUserSchema } from "@/lib/api/schemas/public-user-identity-schema";
import {
  type McpToolOutputSchema,
  objectOutputSchema,
  objectOutputSchemaFromApi,
} from "./builders";
import {
  compactHomeworkSchema,
  compactSectionHomeworkItemSchema,
  contributionWeeksSchema,
  homeworkCreateDefaultSchema,
  homeworkCreateFullSchema,
  homeworkItemFullMcpSchema,
  homeworkUpdateDefaultSchema,
  homeworkUpdateFullSchema,
  publicProfileFullUserSchema,
  publicProfileOutputSchema,
  sectionHomeworkListDefaultSchema,
  sectionHomeworkListFullSchema,
} from "./community-schemas";

function createMcpCommentNodeSchema(includeRenderedBody: boolean): z.ZodType {
  const base = includeRenderedBody
    ? commentNodeBaseSchema
    : commentNodeBaseSchema.omit({ renderedBody: true });
  const schema: z.ZodType = z.lazy(() =>
    base.extend({ replies: z.array(schema) }).strict(),
  );
  return schema;
}

export const compactCommentNodeSchema = createMcpCommentNodeSchema(false);
export const fullCommentNodeSchema = createMcpCommentNodeSchema(true);
export const commentNodeMcpSchema = z.union([
  compactCommentNodeSchema,
  fullCommentNodeSchema,
]);

export const compactDescriptionDetailSchema = descriptionDetailSchema
  .omit({ renderedHtml: true })
  .strict();
export const descriptionDetailMcpSchema = z.union([
  compactDescriptionDetailSchema,
  descriptionDetailSchema.strict(),
]);

function commentListOutputSchema(commentSchema: z.ZodType) {
  return objectOutputSchema({
    ...commentsListResponseSchema.shape,
    data: z.array(commentSchema),
  });
}
function commentThreadOutputSchema(commentSchema: z.ZodType) {
  return objectOutputSchema({
    ...commentThreadResponseSchema.shape,
    thread: z.array(commentSchema),
  });
}
function commentRepliesOutputSchema(commentSchema: z.ZodType) {
  return objectOutputSchema({
    ...commentRepliesResponseSchema.shape,
    thread: z.array(commentSchema),
  });
}
const descriptionOutputShape = {
  target: z.strictObject({
    type: z.enum(DESCRIPTION_TARGET_TYPES),
    targetId: z.union([z.number().int(), z.string()]),
  }),
  description: descriptionDetailMcpSchema,
  history: z.array(descriptionHistoryEntrySchema),
  viewer: viewerContextSchema,
};

export const commentListMcpSchema =
  commentListOutputSchema(commentNodeMcpSchema);
export const commentThreadMcpSchema =
  commentThreadOutputSchema(commentNodeMcpSchema);
const descriptionMcpSchema = objectOutputSchema(descriptionOutputShape);
const descriptionUpsertMcpSchema = objectOutputSchema({
  id: z.string(),
  updated: z.boolean(),
  ...descriptionOutputShape,
});

export const communityModeOutputSchemas = {
  community_user_get: {
    default: publicProfileOutputSchema(compactUserSchema),
    full: publicProfileOutputSchema(publicProfileFullUserSchema),
  },
  community_section_homework_list: {
    default: sectionHomeworkListDefaultSchema,
    full: sectionHomeworkListFullSchema,
  },
  community_section_homework_create: {
    default: homeworkCreateDefaultSchema,
    full: homeworkCreateFullSchema,
  },
  community_section_homework_update: {
    default: homeworkUpdateDefaultSchema,
    full: homeworkUpdateFullSchema,
  },
} satisfies Record<string, Record<"default" | "full", McpToolOutputSchema>>;

export const communityToolOutputSchemas: Record<string, McpToolOutputSchema> = {
  community_user_get: objectOutputSchema({
    user: z.union([compactUserSchema, publicProfileFullUserSchema]),
    weeks: contributionWeeksSchema,
    totalContributions: z.number().int().nonnegative(),
  }),
  community_section_homework_list: objectOutputSchema({
    section: sectionPublicContextSchema,
    homeworks: z.array(compactSectionHomeworkItemSchema),
  }),
  community_section_homework_create: objectOutputSchema({
    id: z.string(),
    homework: z.union([compactHomeworkSchema, homeworkItemFullMcpSchema]),
    reason: z.string().nullable(),
    hint: z.string(),
  }),
  community_section_homework_update: objectOutputSchema({
    homework: z.union([compactHomeworkSchema, homeworkItemFullMcpSchema]),
    reason: z.string().nullable(),
    hint: z.string(),
  }),
  community_section_homework_delete: objectOutputSchema({
    deletedId: z.string(),
    alreadyDeleted: z.boolean(),
    reason: z.string().nullable(),
  }),
  community_comment_list: commentListMcpSchema,
  community_comment_get: commentThreadMcpSchema,
  community_comment_replies: commentRepliesOutputSchema(commentNodeMcpSchema),
  community_comment_create: objectOutputSchema({
    success: z.boolean(),
    id: z.string(),
  }),
  community_comment_update: objectOutputSchema({
    comment: commentNodeMcpSchema,
  }),
  community_comment_delete: objectOutputSchemaFromApi(successResponseSchema),
  community_comment_reaction_add: objectOutputSchema({
    success: z.boolean(),
    changed: z.boolean(),
  }),
  community_comment_reaction_remove: objectOutputSchema({
    success: z.boolean(),
    changed: z.boolean(),
  }),
  community_description_get: descriptionMcpSchema,
  community_description_set: descriptionUpsertMcpSchema,
};
