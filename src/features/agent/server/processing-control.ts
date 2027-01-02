import * as z from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit/write-audit-log";
import { ANALYSIS_VERSION } from "./analysis";
import { controlKey } from "./jobs";

const settings = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("pause") }),
  z.strictObject({
    operation: z.literal("start"),
    archiveDays: z
      .string()
      .trim()
      .min(1)
      .pipe(z.coerce.number<string>().int().min(0).max(36500)),
    dailyLimit: z
      .string()
      .trim()
      .min(1)
      .pipe(z.coerce.number<string>().int().min(1).max(10000)),
  }),
]);

export async function processingControl(
  db: PrismaClient,
  actor: { userId: string; requestId: string },
  form: FormData,
) {
  const input = settings.parse(Object.fromEntries(form));
  await db.$transaction(async (tx) => {
    const previous = await tx.publicationAgentControl.findUnique({
      where: { key: controlKey },
    });
    const patch =
      input.operation === "pause"
        ? { enabledAt: null }
        : {
            enabledAt: previous?.enabledAt ?? new Date(),
            archiveDays: input.archiveDays,
            dailyLimit: input.dailyLimit,
            ...(!previous?.enabledAt ||
            previous.archiveDays !== input.archiveDays
              ? { scanBefore: null, scanFinished: null }
              : {}),
          };
    await tx.publicationAgentControl.upsert({
      where: { key: controlKey },
      create: { key: controlKey, ...patch },
      update: patch,
    });
    await writeAuditLog(
      {
        action: "admin_campus_review",
        channel: "web",
        ...actor,
        targetType: "campus_analysis",
        targetId: controlKey,
        metadata: { ...input, version: ANALYSIS_VERSION },
      },
      tx,
    );
  });
}
