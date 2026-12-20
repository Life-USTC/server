import type { Prisma } from "@/generated/prisma/client";

// Use the same tie breakers for the capped Web queues and paginated REST lists.
export const newestFirst = [
  { createdAt: "desc" },
  { id: "desc" },
] satisfies Prisma.CommentOrderByWithRelationInput[];

export const moderationHomeworkOrder = [
  { deletedAt: "desc" },
  ...newestFirst,
] satisfies Prisma.HomeworkOrderByWithRelationInput[];

export const moderationDescriptionOrder = [
  { lastEditedAt: "desc" },
  { updatedAt: "desc" },
  { id: "desc" },
] satisfies Prisma.DescriptionOrderByWithRelationInput[];
