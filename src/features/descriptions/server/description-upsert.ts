import type { Prisma } from "@/generated/prisma/client";
import {
  type AuditLogParams,
  writeAuditLog,
} from "@/lib/audit/write-audit-log";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { withUserDbContext } from "@/lib/db/prisma";
import { isPrismaUniqueConstraintError } from "@/lib/db/prisma-errors";
import { invalidateDescriptionRepresentations } from "./description-invalidation";
import { writeDescriptionRevision } from "./description-revision";
import {
  type DescriptionTargetType,
  type DescriptionTargetWhere,
  resolveDescriptionTarget,
} from "./description-targets";

type DescriptionUpsertError =
  | "forbidden"
  | "invalid_target"
  | "not_found"
  | "suspended";

type DescriptionEditAuditMetadata = Pick<
  AuditLogParams,
  | "channel"
  | "ipAddress"
  | "oauthClientId"
  | "oauthGrantId"
  | "requestId"
  | "sessionId"
  | "subjectUserId"
  | "userAgent"
> & {
  source?: string;
};

export async function upsertDescriptionContent({
  auditMetadata,
  content,
  targetId,
  targetType,
  userId,
}: {
  auditMetadata?: DescriptionEditAuditMetadata;
  content: string;
  targetId: number | string;
  targetType: DescriptionTargetType;
  userId: string;
}) {
  const viewer = await getViewerContext({ userId });
  if (!viewer.isAuthenticated) {
    return { ok: false as const, error: "forbidden" as DescriptionUpsertError };
  }
  if (viewer.isSuspended) {
    return {
      ok: false as const,
      error: "suspended" as DescriptionUpsertError,
      reason: viewer.suspensionReason,
    };
  }

  const target = resolveDescriptionTarget(targetType, targetId);
  if (!target) {
    return {
      ok: false as const,
      error: "invalid_target" as DescriptionUpsertError,
    };
  }
  const existingTarget = await target.ensureExists();
  if (!existingTarget) {
    return { ok: false as const, error: "not_found" as DescriptionUpsertError };
  }

  const writeDescription = () =>
    withUserDbContext(userId, (tx) =>
      writeDescriptionContentInTransaction(tx, {
        auditMetadata,
        content,
        targetType,
        userId,
        where: target.where,
      }),
    );

  let result: Awaited<ReturnType<typeof writeDescription>>;
  try {
    result = await writeDescription();
  } catch (error) {
    if (!isPrismaUniqueConstraintError(error)) throw error;
    result = await writeDescription();
  }

  await invalidateDescriptionRepresentations(target.where.homeworkId);
  return { ok: true as const, ...result };
}

export async function writeDescriptionContentInTransaction(
  client: Prisma.TransactionClient,
  {
    auditMetadata,
    content,
    targetType,
    userId,
    where,
  }: {
    auditMetadata?: DescriptionEditAuditMetadata;
    content: string;
    targetType: DescriptionTargetType;
    userId: string;
    where: DescriptionTargetWhere;
  },
) {
  const existing = await client.description.findFirst({
    where,
  });
  if (existing && existing.content === content) {
    return { id: existing.id, updated: false };
  }

  const description = await writeDescriptionRevision(client, {
    content,
    target: existing ? { existing } : { where },
    userId,
  });

  await writeDescriptionEditAuditLog({
    client,
    descriptionId: description.id,
    metadata: auditMetadata,
    targetType,
    userId,
  });

  return { id: description.id, updated: true };
}

async function writeDescriptionEditAuditLog({
  client,
  descriptionId,
  metadata,
  targetType,
  userId,
}: {
  client: Prisma.TransactionClient;
  descriptionId: string;
  metadata?: DescriptionEditAuditMetadata;
  targetType: DescriptionTargetType;
  userId: string;
}) {
  const { source, ...audit } = metadata ?? {};
  await writeAuditLog(
    {
      action: "description_edit",
      ...audit,
      userId,
      subjectUserId: audit.subjectUserId ?? userId,
      targetId: descriptionId,
      targetType: "description",
      metadata: {
        targetType,
        changedFields: ["content"],
        ...(source ? { source } : {}),
      },
    },
    client,
  );
}
