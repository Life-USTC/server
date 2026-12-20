import { getAdminUserListItem } from "@/features/admin/server/admin-user-read-model";
import { DESCRIPTION_CONTENT_MAX_LENGTH } from "@/features/descriptions/lib/description-limits";
import { invalidateDescriptionRepresentations } from "@/features/descriptions/server/description-invalidation";
import { writeDescriptionRevision } from "@/features/descriptions/server/description-revision";
import { isValidProfileUsername } from "@/features/profile/lib/profile-username";
import type { AuditChannel, CommentStatus } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit/write-audit-log";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { isPrismaUniqueConstraintError } from "@/lib/db/prisma-errors";
import { runSerializableTransaction } from "@/lib/db/serializable-transaction";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { adminDescriptionInclude } from "./admin-description-projection";
import { getAdminDemotionFailure } from "./admin-role-change";

type AdminUpdateUserBody = {
  isAdmin?: boolean;
  name?: unknown;
  username?: unknown;
};

type AdminCreateSuspensionInput = {
  expiresAt?: string | null;
  note?: string | null;
  reason?: string | null;
  userId: string;
};

type AdminModerateCommentInput = {
  moderationNote?: string | null;
  status: CommentStatus;
};

type AdminModerateDescriptionInput = {
  content: string;
};

type AdminAuditContext = {
  channel?: AuditChannel;
  requestId?: string;
};

function adminAuditAttribution(
  adminUserId: string,
  context?: AdminAuditContext,
) {
  return {
    channel: context?.channel ?? ("rest" as const),
    userId: adminUserId,
    ...(context?.requestId ? { requestId: context.requestId } : {}),
  };
}

function normalizeAdminUserName(value: unknown) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || "";
}

function normalizeAdminUsername(value: unknown) {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

async function buildAdminUserUpdateData(
  id: string,
  parsedBody: AdminUpdateUserBody,
) {
  const data: {
    isAdmin?: boolean;
    name?: string;
    username?: string | null;
  } = {};

  if ("name" in parsedBody) data.name = normalizeAdminUserName(parsedBody.name);

  if ("username" in parsedBody) {
    const username = normalizeAdminUsername(parsedBody.username);
    if (username) {
      if (!isValidProfileUsername(username)) {
        return { ok: false as const, reason: "invalid_username" as const };
      }
      const existing = await prisma.user.findUnique({
        where: { username },
        select: { id: true },
      });
      if (existing && existing.id !== id) {
        return { ok: false as const, reason: "username_taken" as const };
      }
    }
    data.username = username;
  }

  if ("isAdmin" in parsedBody && typeof parsedBody.isAdmin === "boolean") {
    data.isAdmin = parsedBody.isAdmin;
  }

  return { data, ok: true as const };
}

function parseSuspensionDate(value: string | null | undefined) {
  const parsed = parseDateInput(value);
  if (parsed === undefined) {
    return { ok: false as const, reason: "invalid_expires_at" as const };
  }
  return { expiresAt: parsed, ok: true as const };
}

export async function updateAdminUser(
  adminUserId: string,
  id: string,
  parsedBody: AdminUpdateUserBody,
  audit?: AdminAuditContext,
) {
  const parsed = await buildAdminUserUpdateData(id, parsedBody);
  if (!parsed.ok) return parsed;

  const updateUser = () =>
    runSerializableTransaction(async (tx) => {
      // Set the actor on every serializable attempt, before any protected write.
      await tx.$queryRaw`SELECT set_config('app.user_id', ${adminUserId}, true)`;
      const existingUser = await tx.user.findUnique({
        where: { id },
        select: { id: true, isAdmin: true, name: true, username: true },
      });
      if (!existingUser) {
        return { ok: false as const, reason: "not_found" as const };
      }

      if (parsed.data.isAdmin === false && existingUser.isAdmin) {
        const reason = await getAdminDemotionFailure(tx, adminUserId, id);
        if (reason) return { ok: false as const, reason };
      }

      const profileChangedFields = [
        ...(parsed.data.name !== undefined &&
        parsed.data.name !== existingUser.name
          ? ["name"]
          : []),
        ...(parsed.data.username !== undefined &&
        parsed.data.username !== existingUser.username
          ? ["username"]
          : []),
      ];
      const roleChanged =
        parsed.data.isAdmin !== undefined &&
        parsed.data.isAdmin !== existingUser.isAdmin;
      const updatedUser = await tx.user.update({
        where: { id },
        data: parsed.data,
        select: { id: true },
      });
      if (profileChangedFields.length > 0) {
        await writeAuditLog(
          {
            action: "admin_user_profile_update",
            ...adminAuditAttribution(adminUserId, audit),
            subjectUserId: id,
            targetId: id,
            targetType: "user",
            metadata: { changedFields: profileChangedFields },
          },
          tx,
        );
      }
      if (roleChanged) {
        await writeAuditLog(
          {
            action: "admin_user_role_update",
            ...adminAuditAttribution(adminUserId, audit),
            subjectUserId: id,
            targetId: id,
            targetType: "user",
            metadata: { changedFields: ["isAdmin"] },
          },
          tx,
        );
      }
      return { id: updatedUser.id, ok: true as const };
    }, "Failed to update admin user");

  let updated: Awaited<ReturnType<typeof updateUser>>;
  try {
    updated = await updateUser();
  } catch (error) {
    if (
      parsed.data.username === undefined ||
      !isPrismaUniqueConstraintError(error)
    ) {
      throw error;
    }
    return { ok: false as const, reason: "username_taken" as const };
  }
  if (!updated.ok) return updated;

  const user = await getAdminUserListItem(updated.id);
  if (!user) return { ok: false as const, reason: "not_found" as const };

  return {
    ok: true as const,
    user,
  };
}

export async function listAdminSuspensions() {
  return prisma.userSuspension.findMany({
    include: {
      user: {
        select: { id: true, name: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createAdminSuspension(
  adminUserId: string,
  input: AdminCreateSuspensionInput,
  audit?: AdminAuditContext,
) {
  const expiresAt = parseSuspensionDate(input.expiresAt);
  if (!expiresAt.ok) return expiresAt;

  return changeSuspension(
    adminUserId,
    {
      action: "suspend",
      targetId: input.userId.trim(),
      reason: input.reason?.trim() ?? null,
      note: input.note?.trim() ?? null,
      expiresAt: expiresAt.expiresAt,
    },
    audit,
  );
}

export function liftAdminSuspension(
  adminUserId: string,
  id: string,
  audit?: AdminAuditContext,
) {
  return changeSuspension(adminUserId, { action: "lift", targetId: id }, audit);
}

type SuspensionDecision =
  | {
      action: "suspend";
      targetId: string;
      reason: string | null;
      note: string | null;
      expiresAt: Date | null;
    }
  | { action: "lift"; targetId: string };

type SuspensionChange =
  | {
      outcome: "changed" | "unchanged";
      suspensionId: string;
      actorReason: null;
    }
  | {
      outcome: "not_found" | "cannot_suspend_self" | "not_admin" | "suspended";
      suspensionId: null;
      actorReason: string | null;
    };

async function changeSuspension(
  adminUserId: string,
  decision: SuspensionDecision,
  audit?: AdminAuditContext,
) {
  return withUserDbContext(adminUserId, async (tx) => {
    const create = decision.action === "suspend" ? decision : null;
    const [change] = await tx.$queryRaw<SuspensionChange[]>`
      SELECT outcome, suspension_id AS "suspensionId", actor_reason AS "actorReason"
      FROM public.change_user_suspension(
        ${decision.action}::text, ${decision.targetId}::text, ${create?.reason ?? null}::text,
        ${create?.note ?? null}::text, ${create?.expiresAt ?? null}::timestamp
      )
    `;
    if (change.suspensionId === null) {
      return {
        ok: false as const,
        reason: change.outcome,
        actorReason: change.actorReason,
      };
    }
    const suspension = await tx.userSuspension.findUniqueOrThrow({
      where: { id: change.suspensionId },
    });
    if (change.outcome === "changed") {
      await writeAuditLog(
        {
          action: create ? "admin_user_suspend" : "admin_user_unsuspend",
          ...adminAuditAttribution(adminUserId, audit),
          subjectUserId: suspension.userId,
          targetId: suspension.userId,
          targetType: "user",
          metadata: create
            ? { reasonProvided: Boolean(create.reason) }
            : { suspensionId: suspension.id },
        },
        tx,
      );
    }
    return { ok: true as const, suspension };
  });
}

export async function moderateComment(
  adminUserId: string,
  id: string,
  input: AdminModerateCommentInput,
  audit?: AdminAuditContext,
) {
  const { status, moderationNote } = input;
  const result = await withUserDbContext(adminUserId, async (tx) => {
    const existing = await tx.comment.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
    if (!existing) return { ok: false as const, reason: "not_found" as const };

    const now = new Date();
    const comment = await tx.comment.update({
      where: { id },
      data: {
        status,
        moderationNote: moderationNote ?? null,
        moderatedAt: now,
        moderatedById: adminUserId,
        deletedAt: status === "deleted" ? now : null,
      },
    });

    await writeAuditLog(
      {
        action: "admin_comment_moderate",
        ...adminAuditAttribution(adminUserId, audit),
        ...(existing.userId ? { subjectUserId: existing.userId } : {}),
        targetId: id,
        targetType: "comment",
        metadata: {
          status,
          moderationNoteProvided: Boolean(moderationNote?.trim()),
        },
      },
      tx,
    );

    return { comment, ok: true as const };
  });

  return result;
}

export async function moderateDescription(
  adminUserId: string,
  id: string,
  input: AdminModerateDescriptionInput,
  audit?: AdminAuditContext,
) {
  if (input.content.length > DESCRIPTION_CONTENT_MAX_LENGTH) {
    return { ok: false as const, reason: "invalid_content" as const };
  }

  const result = await withUserDbContext(adminUserId, async (tx) => {
    const existing = await tx.description.findUnique({
      where: { id },
      select: { id: true, content: true },
    });
    if (!existing) return { ok: false as const, reason: "not_found" as const };

    const updated = await writeDescriptionRevision(tx, {
      content: input.content,
      include: adminDescriptionInclude,
      target: { existing },
      userId: adminUserId,
    });

    await writeAuditLog(
      {
        action: "admin_description_moderate",
        ...adminAuditAttribution(adminUserId, audit),
        targetId: id,
        targetType: "description",
        metadata: {
          changedFields: ["content"],
        },
      },
      tx,
    );

    return { description: updated, ok: true as const };
  });

  if (result.ok) {
    await invalidateDescriptionRepresentations(result.description.homeworkId);
  }
  return result;
}
