import { scheduleInvalidateCalendarExportsForSection } from "@/features/calendar/server/calendar-export-invalidation";
import type { Homework } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit/write-audit-log";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { isPrismaUniqueConstraintError } from "@/lib/db/prisma-errors";
import {
  type HomeworkAuditContext,
  homeworkAuditAttribution,
} from "./homework-audit";
import type { CreateHomeworkInput } from "./homework-create";
import { submissionWindowError } from "./homework-dates";
import { updateHomeworkDescription } from "./homework-description";
import {
  type HomeworkWriteAuthError,
  requireActiveHomeworkWriter,
} from "./homework-write-auth";

type HomeworkUpdate = Partial<
  Omit<CreateHomeworkInput, "sectionId" | "sectionJwId">
>;

type HomeworkMutationError =
  "deleted" | "forbidden" | "no_changes" | "not_found" | HomeworkWriteAuthError;

export async function updateHomework(input: {
  homeworkId: string;
  update: HomeworkUpdate;
  userId: string;
  audit?: HomeworkAuditContext;
}) {
  const { homeworkId, userId, update } = input;
  const { description } = update;
  const message = submissionWindowError(
    update.submissionStartAt,
    update.submissionDueAt,
  );
  if (message) return { ok: false, error: "date", message } as const;

  // Allowlist mutable fields in audit order. Undefined omits a field, null clears it.
  const fields: Omit<HomeworkUpdate, "description"> = {};
  if (update.title !== undefined) fields.title = update.title;
  if (update.isMajor !== undefined) fields.isMajor = update.isMajor;
  if (update.requiresTeam !== undefined)
    fields.requiresTeam = update.requiresTeam;
  if (update.publishedAt !== undefined) fields.publishedAt = update.publishedAt;
  if (update.submissionStartAt !== undefined)
    fields.submissionStartAt = update.submissionStartAt;
  if (update.submissionDueAt !== undefined)
    fields.submissionDueAt = update.submissionDueAt;
  const fieldNames = Object.keys(fields);
  if (!fieldNames.length && description === undefined)
    return { ok: false, error: "no_changes" } as const;

  const writer = await requireActiveHomeworkWriter(userId);
  if (!writer.ok) return writer;
  const writeHomeworkUpdate = () =>
    withUserDbContext(userId, async (tx) => {
      // Concurrent collaborators may change opposite ends of the window.
      // Read the saved boundary and check deletion under the same lock as the edit.
      const [current] = await tx.$queryRaw<
        Pick<Homework, "sectionId" | "submissionStartAt" | "submissionDueAt">[]
      >`
        SELECT "sectionId", "submissionStartAt", "submissionDueAt"
        FROM "Homework" WHERE id = ${homeworkId} AND "deletedAt" IS NULL
        FOR NO KEY UPDATE
      `;
      if (!current) {
        // A locking read uses the UPDATE policy, which hides deleted rows.
        // Only the public read can distinguish a deleted target from a missing one.
        const record = await tx.homework.findUnique({
          where: { id: homeworkId },
          select: { deletedAt: true },
        });
        if (!record) return { ok: false, error: "not_found" } as const;
        return {
          ok: false,
          error: record.deletedAt ? "deleted" : "forbidden",
        } as const;
      }

      if (
        fields.submissionStartAt !== undefined ||
        fields.submissionDueAt !== undefined
      ) {
        const proposed = { ...current, ...fields };
        const message = submissionWindowError(
          proposed.submissionStartAt,
          proposed.submissionDueAt,
        );
        if (message) return { ok: false, error: "date", message } as const;
      }

      if (fieldNames.length) {
        await tx.homework.update({
          where: { id: homeworkId },
          data: { ...fields, updatedById: userId },
          select: { id: true },
        });
      }

      await updateHomeworkDescription(tx, { description, homeworkId, userId });
      await writeAuditLog(
        {
          action: "homework_update",
          ...homeworkAuditAttribution(userId, input.audit),
          targetId: homeworkId,
          targetType: "homework",
          metadata: {
            sectionId: current.sectionId,
            changedFields:
              description === undefined
                ? fieldNames
                : ["description", ...fieldNames],
          },
        },
        tx,
      );
      return { ok: true, sectionId: current.sectionId } as const;
    });

  const result = await writeHomeworkUpdate().catch((error: unknown) => {
    if (!isPrismaUniqueConstraintError(error)) throw error;
    return writeHomeworkUpdate();
  });
  if (!result.ok) return result;
  scheduleInvalidateCalendarExportsForSection(result.sectionId);
  return { ok: true as const };
}

type DeleteHomeworkInput = {
  audit?: HomeworkAuditContext;
  homeworkId: string;
  userId: string;
};

export function deleteHomework(input: DeleteHomeworkInput) {
  return deleteHomeworkWithAuthority(input, false);
}

export function deleteHomeworkForModeration(input: DeleteHomeworkInput) {
  return deleteHomeworkWithAuthority(input, true);
}

async function deleteHomeworkWithAuthority(
  input: DeleteHomeworkInput,
  moderation: boolean,
) {
  const [viewer, homework] = await Promise.all([
    requireActiveHomeworkWriter(input.userId),
    prisma.homework.findUnique({
      where: { id: input.homeworkId },
      select: {
        id: true,
        createdById: true,
        deletedAt: true,
        sectionId: true,
      },
    }),
  ]);
  if (!viewer.ok) return viewer;

  if (!homework) {
    return { ok: false as const, error: "not_found" as HomeworkMutationError };
  }

  if (
    moderation ? !viewer.viewer.isAdmin : homework.createdById !== input.userId
  ) {
    return { ok: false as const, error: "forbidden" as HomeworkMutationError };
  }

  if (homework.deletedAt) {
    return { ok: true as const, alreadyDeleted: true };
  }

  const result = await withUserDbContext(input.userId, async (tx) => {
    const deleted = await tx.homework.updateMany({
      where: { id: input.homeworkId, deletedAt: null },
      data: {
        deletedAt: new Date(),
        deletedById: input.userId,
        updatedById: input.userId,
      },
    });

    if (deleted.count === 0) {
      const current = await tx.homework.findUnique({
        where: { id: input.homeworkId },
        select: { createdById: true, deletedAt: true },
      });
      if (!current)
        return {
          ok: false as const,
          error: "not_found" as HomeworkMutationError,
        };
      if (
        current.deletedAt &&
        (moderation
          ? viewer.viewer.isAdmin
          : current.createdById === input.userId)
      ) {
        return { ok: true as const, alreadyDeleted: true };
      }
      return {
        ok: false as const,
        error: "forbidden" as HomeworkMutationError,
      };
    }

    await writeAuditLog(
      {
        action: "homework_delete",
        ...homeworkAuditAttribution(input.userId, input.audit),
        targetId: homework.id,
        targetType: "homework",
        metadata: { sectionId: homework.sectionId },
      },
      tx,
    );
    return { ok: true as const, alreadyDeleted: false };
  });

  if (result.ok && !result.alreadyDeleted) {
    scheduleInvalidateCalendarExportsForSection(homework.sectionId);
  }
  return result;
}
