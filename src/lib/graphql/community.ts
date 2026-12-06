import { GraphQLError } from "graphql";
import { commentTargetMutationInputSchema } from "@/features/comments/lib/comment-target-input-schemas";
import {
  loadCommentReplies,
  loadCommentThread,
  loadFocusedCommentThread,
} from "@/features/comments/server/comment-read-model";
import {
  commentListTargetPayload,
  commentThreadTargetPayload,
} from "@/features/comments/server/comment-target-payload";
import { resolveCommentTargetReference } from "@/features/comments/server/comment-target-resolution";
import {
  type DescriptionTargetType,
  resolveDescriptionTargetReference,
} from "@/features/descriptions/server/description-targets";
import { getResolvedDescriptionPayload } from "@/features/descriptions/server/descriptions-server";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { normalizePagination } from "@/lib/pagination";
import { requireGraphqlScope } from "./auth";
import type { GraphqlContext } from "./context";
import { validateOptionalGraphqlId } from "./input-boundaries";
import { requireMutationId } from "./mutation-input";
import { type GraphqlPageInput, normalizeGraphqlPage } from "./pagination";

export const graphqlCommunityTypeDefs = /* GraphQL */ `
  input CommentTargetInput {
    targetType: CommentTargetType!
    targetId: ID
    courseJwId: Int
    sectionJwId: Int
    sectionId: ID
    teacherId: ID
    sectionTeacherId: Int
    homeworkId: ID
    youngId: String
  }
  input DescriptionTargetInput {
    targetType: DescriptionTargetType!
    targetId: ID
    courseJwId: Int
    sectionJwId: Int
    teacherId: Int
    homeworkId: ID
  }
  type CommunityViewer {
    userId: ID
    name: String
    image: String
    isAdmin: Boolean!
    isAuthenticated: Boolean!
    isSuspended: Boolean!
    suspensionReason: String
    suspensionExpiresAt: DateTime
  }
  type CommentAuthor {
    id: ID
    name: String
    image: String
    isUstcVerified: Boolean!
    isAdmin: Boolean!
    isGuest: Boolean!
  }
  type CommentAttachment {
    id: ID!
    uploadId: ID!
    filename: String!
    url: String!
    contentType: String
    size: Float!
  }
  type CommentReaction {
    type: CommentReactionType!
    count: Int!
    viewerHasReacted: Boolean!
  }
  type CommunityComment {
    id: ID!
    body: String!
    renderedBody: String!
    visibility: CommentVisibility!
    status: String!
    author: CommentAuthor
    authorHidden: Boolean!
    isAnonymous: Boolean!
    isAuthor: Boolean!
    createdAt: DateTime!
    updatedAt: DateTime!
    parentId: ID
    rootId: ID
    replies: [CommunityComment!]!
    repliesNextCursor: String
    isAncestryPlaceholder: Boolean
    attachments: [CommentAttachment!]!
    reactions: [CommentReaction!]!
    canReact: Boolean!
    canReply: Boolean!
    canEdit: Boolean!
    canDelete: Boolean!
    canModerate: Boolean!
  }
  type CommentTarget {
    type: String
    targetId: ID
    courseId: Int
    sectionId: Int
    teacherId: Int
    sectionTeacherId: Int
    homeworkId: ID
    youngEventId: Int
    youngId: String
    courseJwId: Int
    courseName: String
    sectionJwId: Int
    sectionCode: String
    teacherName: String
    youngEventName: String
    homeworkTitle: String
    homeworkSectionJwId: Int
    homeworkSectionCode: String
    sectionTeacherSectionId: Int
    sectionTeacherTeacherId: Int
    sectionTeacherSectionJwId: Int
    sectionTeacherSectionCode: String
    sectionTeacherTeacherName: String
    sectionTeacherCourseJwId: Int
    sectionTeacherCourseName: String
  }
  type CommentPage {
    items: [CommunityComment!]!
    pageInfo: PageInfo!
    hiddenCount: Int!
    viewer: CommunityViewer!
    target: CommentTarget!
  }
  type CommentThread {
    thread: [CommunityComment!]!
    focusId: ID!
    hiddenCount: Int!
    viewer: CommunityViewer!
    target: CommentTarget!
  }
  type CommentReplies {
    rootId: ID!
    thread: [CommunityComment!]!
    nextCursor: String
    viewer: CommunityViewer!
  }
  type DescriptionEditor { id: ID!, name: String, image: String, username: String }
  type CommunityDescription {
    id: ID
    content: String!
    renderedHtml: String!
    updatedAt: DateTime
    lastEditedAt: DateTime
    lastEditedBy: DescriptionEditor
  }
  type DescriptionEdit {
    id: ID!
    createdAt: DateTime!
    previousContent: String
    nextContent: String!
    editor: DescriptionEditor
  }
  type DescriptionPayload {
    description: CommunityDescription!
    history: [DescriptionEdit!]!
    viewer: CommunityViewer!
  }
  extend type Community {
    comments(target: CommentTargetInput!, page: PageInput): CommentPage!
    comment(id: ID!): CommentThread!
    commentReplies(id: ID!, cursor: String, limit: Int = 20): CommentReplies!
    description(target: DescriptionTargetInput!, includeHistory: Boolean = false): DescriptionPayload!
  }
`;

function readViewer(
  context: GraphqlContext,
  feature: "community.comment" | "community.description",
) {
  if (context.principal.kind === "anonymous") return null;
  return requireGraphqlScope(context.principal, { feature, action: "read" })
    .userId;
}
function failure(code: string, message: string): never {
  throw new GraphQLError(message, { extensions: { code } });
}
function optionalId(value: string | null | undefined, field: string) {
  return value == null ? undefined : requireMutationId(value, field);
}

export const graphqlCommunityResolvers = {
  async comments(
    _parent: unknown,
    args: { target: object; page?: GraphqlPageInput | null },
    context: GraphqlContext,
  ) {
    const viewerUserId = readViewer(context, "community.comment");
    const parsed = commentTargetMutationInputSchema.safeParse(
      Object.fromEntries(
        Object.entries(args.target).filter(([, value]) => value != null),
      ),
    );
    if (!parsed.success) failure("BAD_USER_INPUT", "Invalid comment target.");
    const { targetId, ...target } = parsed.data;
    const resolved = await resolveCommentTargetReference({
      ...target,
      rawTargetId: targetId,
      allowDirectSectionTeacherId: true,
      verifyExistence: true,
      includeTargetMetadata: true,
    });
    if (!resolved.ok)
      failure(
        resolved.error === "invalid_target" ? "BAD_USER_INPUT" : "NOT_FOUND",
        "Comment target not found or invalid.",
      );
    const pagination = normalizePagination(normalizeGraphqlPage(args.page));
    const result = await loadCommentThread({
      target: resolved.target,
      pagination,
      viewerUserId,
    });
    return {
      items: result.comments,
      pageInfo: {
        page: pagination.page,
        pageSize: pagination.pageSize,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / pagination.pageSize)),
      },
      hiddenCount: result.hiddenCount,
      viewer: result.viewer,
      target: await commentListTargetPayload(
        parsed.data.targetType,
        resolved.target,
      ),
    };
  },
  async comment(
    _parent: unknown,
    args: { id: string },
    context: GraphqlContext,
  ) {
    const viewerUserId = readViewer(context, "community.comment");
    const result = await loadFocusedCommentThread({
      commentId: requireMutationId(args.id, "id"),
      viewerUserId,
    });
    if (!result.ok)
      failure(
        result.error === "not_found" ? "NOT_FOUND" : "FORBIDDEN",
        "Comment unavailable.",
      );
    return { ...result, target: commentThreadTargetPayload(result.target) };
  },
  async commentReplies(
    _parent: unknown,
    args: { id: string; cursor?: string | null; limit?: number | null },
    context: GraphqlContext,
  ) {
    const viewerUserId = readViewer(context, "community.comment");
    const limit = args.limit ?? 20;
    if (limit < 1 || limit > 20)
      failure("BAD_USER_INPUT", "limit must be between 1 and 20.");
    const result = await loadCommentReplies({
      commentId: requireMutationId(args.id, "id"),
      cursor: optionalId(args.cursor, "cursor"),
      pageSize: limit,
      viewerUserId,
    });
    if (!result.ok)
      failure(
        result.error === "not_found"
          ? "NOT_FOUND"
          : result.error === "forbidden"
            ? "FORBIDDEN"
            : "BAD_USER_INPUT",
        "Comment replies unavailable or cursor invalid.",
      );
    return result;
  },
  async description(
    _parent: unknown,
    args: {
      target: {
        targetType: DescriptionTargetType;
        targetId?: string | null;
        courseJwId?: number | null;
        sectionJwId?: number | null;
        teacherId?: number | null;
        homeworkId?: string | null;
      };
      includeHistory?: boolean | null;
    },
    context: GraphqlContext,
  ) {
    const userId = readViewer(context, "community.description");
    const input = args.target;
    const resolved = await resolveDescriptionTargetReference({
      targetType: input.targetType,
      rawTargetId: optionalId(input.targetId, "targetId"),
      courseJwId: validateOptionalGraphqlId(input.courseJwId, "courseJwId"),
      sectionJwId: validateOptionalGraphqlId(input.sectionJwId, "sectionJwId"),
      teacherId: validateOptionalGraphqlId(input.teacherId, "teacherId"),
      homeworkId: optionalId(input.homeworkId, "homeworkId"),
      verifyExistence: true,
    });
    if (!resolved.ok)
      failure(
        resolved.error === "target_not_found" ? "NOT_FOUND" : "BAD_USER_INPUT",
        "Description target not found or invalid.",
      );
    return getResolvedDescriptionPayload(
      resolved.target,
      await getViewerContext({ userId }),
      { includeHistory: args.includeHistory === true },
    );
  },
};
