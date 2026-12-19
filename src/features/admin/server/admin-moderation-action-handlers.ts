import { error, fail } from "@sveltejs/kit";
import { deleteHomeworkForModeration } from "@/features/homeworks/server/homework-mutations";
import type { CommentStatus } from "@/generated/prisma/client";
import {
  liftAdminSuspension,
  moderateComment,
  moderateDescription,
} from "./admin-api-service";
import {
  type AdminModerationActionEvent,
  getAdminModerationActionContext,
  requiredModerationFormId,
} from "./admin-moderation-action-context";

export async function moderateDescriptionAction({
  locals,
  request,
}: AdminModerationActionEvent) {
  const { admin, copy, form, requestId } =
    await getAdminModerationActionContext({
      locals,
      request,
    });
  const id = requiredModerationFormId(form, copy.missingDescriptionId);
  if (typeof id !== "string") return id;
  const content = String(form.get("content") ?? "");

  const result = await moderateDescription(
    admin.id,
    id,
    { content },
    { channel: "web", requestId },
  );
  if (!result.ok && result.reason === "invalid_content") {
    return fail(400, {
      kind: "error",
      message: copy.descriptionInvalidContent,
    });
  }
  if (!result.ok)
    return fail(404, { kind: "error", message: copy.descriptionNotFound });

  return { kind: "success", message: copy.descriptionUpdateSuccess };
}

export async function moderateCommentAction({
  locals,
  request,
}: AdminModerationActionEvent) {
  const { admin, copy, form, requestId } =
    await getAdminModerationActionContext({
      locals,
      request,
    });
  const id = requiredModerationFormId(form, copy.missingCommentId);
  if (typeof id !== "string") return id;
  const status = String(form.get("status") ?? "active");
  const moderationNote = String(form.get("moderationNote") ?? "").trim();
  if (!["active", "softbanned", "deleted"].includes(status)) {
    return fail(400, { kind: "error", message: copy.invalidStatus });
  }
  const result = await moderateComment(
    admin.id,
    id,
    {
      moderationNote: moderationNote || null,
      status: status as CommentStatus,
    },
    { channel: "web", requestId },
  );
  if (!result.ok) {
    return fail(404, { kind: "error", message: copy.missingCommentId });
  }
  return { kind: "success", message: copy.commentUpdateSuccess };
}

export async function deleteHomeworkAction({
  locals,
  request,
}: AdminModerationActionEvent) {
  const { admin, copy, form, requestId } =
    await getAdminModerationActionContext({
      locals,
      request,
    });
  const id = requiredModerationFormId(form, copy.missingHomeworkId);
  if (typeof id !== "string") return id;
  const result = await deleteHomeworkForModeration({
    audit: { channel: "web", requestId },
    homeworkId: id,
    userId: admin.id,
  });
  if (!result.ok) {
    return result.error === "not_found"
      ? fail(404, { kind: "error", message: copy.homeworkNotFound })
      : fail(403, { kind: "error", message: copy.homeworkForbidden });
  }
  return { kind: "success", message: copy.deleteHomeworkSuccess };
}

export async function liftSuspensionAction({
  locals,
  request,
}: AdminModerationActionEvent) {
  const { admin, copy, form, requestId } =
    await getAdminModerationActionContext(
      {
        locals,
        request,
      },
      { requireRecent: true },
    );
  const id = requiredModerationFormId(form, copy.missingSuspensionId);
  if (typeof id !== "string") return id;
  const result = await liftAdminSuspension(admin.id, id, {
    channel: "web",
    requestId,
  });
  if (!result.ok) {
    if (result.reason === "suspended") error(403, "Suspended");
    if (result.reason === "not_admin") error(403, "Forbidden");
    return fail(404, { kind: "error", message: copy.missingSuspensionId });
  }
  return { kind: "success", message: copy.liftSuspensionSuccess };
}
