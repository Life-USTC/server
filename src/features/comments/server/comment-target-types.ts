import type { CommentTargetType, ResolvedCommentTarget } from "./comment-utils";

export type CommentTargetInput = {
  courseJwId?: unknown;
  homeworkId?: string;
  youngId?: unknown;
  targetId?: unknown;
  sectionId?: unknown;
  sectionJwId?: unknown;
  sectionTeacherId?: unknown;
  targetType: CommentTargetType;
  teacherId?: unknown;
};

export type CommentTargetReferenceInput = Omit<
  CommentTargetInput,
  "targetId"
> & {
  rawTargetId?: unknown;
  allowDirectSectionTeacherId?: boolean;
  verifyExistence?: boolean;
  /** Select the public target payload while verifying the target. */
  includeTargetMetadata?: boolean;
};

export type ResolvedCommentTargetReference =
  | {
      ok: true;
      target: ResolvedCommentTarget;
      targetType: CommentTargetType;
    }
  | {
      ok: false;
      error: "invalid_target" | "target_not_found";
      targetId: unknown;
      targetType: CommentTargetType | string;
    };

export type UnresolvedCommentTargetReference = Extract<
  ResolvedCommentTargetReference,
  { ok: false }
>;

export type ResolvedCommentMutationTarget =
  | { ok: true; whereTarget: ResolvedCommentTarget["whereTarget"] }
  | { ok: true; sectionId: number; teacherId: number }
  | UnresolvedCommentTargetReference;
