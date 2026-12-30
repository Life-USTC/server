import * as z from "zod";
import { dateTimeSchema } from "./response-schema-primitives";

export const commentAuthorSummarySchema = z.object({
  id: z.string().optional(),
  name: z.string().nullable(),
  image: z.string().nullable().optional(),
  isUstcVerified: z.boolean(),
  isAdmin: z.boolean(),
  isGuest: z.boolean(),
});

export const commentAttachmentSummarySchema = z.object({
  id: z.string(),
  uploadId: z.string(),
  filename: z.string(),
  url: z.string(),
  contentType: z.string().nullable(),
  size: z.number().int(),
});

export const commentReactionSummarySchema = z.object({
  type: z.string(),
  count: z.number().int().nonnegative(),
  viewerHasReacted: z.boolean(),
});

export const commentNodeBaseSchema = z.object({
  id: z.string(),
  body: z.string(),
  renderedBody: z.string(),
  visibility: z.string(),
  status: z.string(),
  author: commentAuthorSummarySchema.nullable(),
  authorHidden: z.boolean(),
  isAnonymous: z.boolean(),
  isAuthor: z.boolean(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
  parentId: z.string().nullable(),
  rootId: z.string().nullable(),
  repliesNextCursor: z.string().nullable(),
  isAncestryPlaceholder: z.boolean().optional(),
  attachments: z.array(commentAttachmentSummarySchema),
  reactions: z.array(commentReactionSummarySchema),
  canReact: z.boolean(),
  canReply: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canModerate: z.boolean(),
});

export type CommentNode = z.infer<typeof commentNodeBaseSchema> & {
  replies: CommentNode[];
};

export const commentNodeSchema: z.ZodType<CommentNode> = z.lazy(() =>
  commentNodeBaseSchema.extend({ replies: z.array(commentNodeSchema) }),
);
