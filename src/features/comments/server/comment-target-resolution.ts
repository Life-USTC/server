import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { prisma } from "@/lib/db/prisma";
import { parseInteger } from "@/lib/integers";
import {
  createCommentStageCounter,
  observeCommentStage,
} from "./comment-stage-analytics";
import { resolveCommentListTargetReference } from "./comment-target-list-resolution";
import type {
  CommentTargetInput,
  ResolvedCommentMutationTarget,
} from "./comment-target-types";
import {
  invalidTarget,
  resolveCommentTargetReferenceWithoutListMetadata,
  resolveYoungCommentTarget,
  targetNotFound,
} from "./comment-target-verify-resolution";

export type {
  CommentTargetInput,
  ResolvedCommentMutationTarget,
} from "./comment-target-types";

export function resolveCommentListTarget({
  targetId,
  ...target
}: CommentTargetInput) {
  const counter = createCommentStageCounter({
    dbContext: "none",
    dbLabel: "app",
  });
  return runCloudflareTraceSpan(
    "target.resolve",
    { targetType: target.targetType },
    () =>
      observeCommentStage({
        counter,
        stage: "target.resolve",
        work: () =>
          resolveCommentListTargetReference(
            {
              ...target,
              rawTargetId: targetId,
              allowDirectSectionTeacherId: true,
              includeTargetMetadata: true,
              verifyExistence: true,
            },
            parseInteger(target.sectionJwId),
            parseInteger(target.courseJwId),
            counter,
          ),
      }),
  );
}

export async function resolveCommentMutationTargetReference({
  targetId,
  ...target
}: CommentTargetInput): Promise<ResolvedCommentMutationTarget> {
  const input = {
    ...target,
    rawTargetId: targetId,
    allowDirectSectionTeacherId: true,
    verifyExistence: true,
    includeTargetMetadata: false,
  };
  const resolved =
    input.targetType === "young-event"
      ? await resolveYoungCommentTarget(input)
      : await resolveCommentTargetReferenceWithoutListMetadata(
          input,
          parseInteger(input.sectionJwId),
          parseInteger(input.courseJwId),
        );

  if (!resolved.ok) return resolved;
  if (input.targetType !== "section-teacher") {
    return { ok: true, whereTarget: resolved.target.whereTarget };
  }

  if (resolved.target.sectionId && resolved.target.teacherId) {
    return {
      ok: true,
      sectionId: resolved.target.sectionId,
      teacherId: resolved.target.teacherId,
    };
  }

  if (resolved.target.sectionTeacherId) {
    const sectionTeacher = await prisma.sectionTeacher.findFirst({
      where: { id: resolved.target.sectionTeacherId, retiredAt: null },
      select: { sectionId: true, teacherId: true },
    });
    if (sectionTeacher) {
      return { ok: true, ...sectionTeacher };
    }
    return targetNotFound("section-teacher", resolved.target.sectionTeacherId);
  }

  return invalidTarget("section-teacher");
}
