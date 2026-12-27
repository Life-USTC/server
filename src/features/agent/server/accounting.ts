import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getCloudflareOtlp } from "@/lib/ports/runtime";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { analysisProblem } from "./analysis-problem";
import { type AgentMeter, createMeter } from "./meter";
import { recordAgentRun } from "./run-telemetry";

export class BudgetExceeded extends Error {}
export type Budget = { bucket: string; limit: number };

export async function reserve(
  tx: Prisma.TransactionClient,
  budget: Budget,
  now: Date,
) {
  const day = formatShanghaiDate(now);
  if (!Number.isSafeInteger(budget.limit) || budget.limit <= 0)
    throw new BudgetExceeded();
  const reserved = await tx.$executeRaw`
   INSERT INTO "AgentBudget" ("bucket","day",runs) VALUES (${budget.bucket},${day}::date,1)
   ON CONFLICT ("bucket","day") DO UPDATE SET runs="AgentBudget".runs+1
   WHERE "AgentBudget".runs<${budget.limit}
 `;
  if (!reserved) throw new BudgetExceeded();
}

// Both optional columns are installed in the same transaction. This check lets
// the ledger keep recording runs if the Worker starts before the migration.
export async function hasRunDiagnostics(db: Prisma.TransactionClient) {
  const [row] = await db.$queryRaw<{ available: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute
      WHERE attrelid = 'public."AgentRun"'::regclass
        AND attname = 'problem' AND attnum > 0 AND NOT attisdropped
    ) AS available
  `;
  return row?.available === true;
}

export async function measured<T>(
  db: PrismaClient,
  options: {
    id?: string;
    purpose: string;
    version: number;
    budgets: Budget[];
    model?: string;
    revisionId?: string;
  },
  execute: (meter: AgentMeter) => Promise<T>,
) {
  const { purpose, version, revisionId } = options;
  const id = options.id ?? crypto.randomUUID();
  const now = new Date();
  const meter = createMeter(options.model);
  meter.runId = id;
  if (getCloudflareOtlp()) meter.steps = [];
  const diagnostics = await db.$transaction(async (tx) => {
    for (const budget of options.budgets) await reserve(tx, budget, now);
    const available =
      revisionId === undefined ? null : await hasRunDiagnostics(tx);
    await tx.agentRun.create({
      select: { id: true },
      data: {
        id,
        purpose,
        version,
        model: meter.model,
        status: "running",
        tools: [],
        ...(available ? { revisionId } : {}),
      },
    });
    return available;
  });
  let status: "complete" | "failed" = "failed";
  let problem: string | undefined;
  try {
    const result = await execute(meter);
    status = "complete";
    return result;
  } catch (error) {
    problem = analysisProblem(error);
    throw error;
  } finally {
    const finishedAt = new Date();
    recordAgentRun({
      id,
      purpose,
      version,
      start: now,
      end: finishedAt,
      status,
      problem,
      meter,
    });
    const diagnostic =
      problem !== undefined && (diagnostics ?? (await hasRunDiagnostics(db)))
        ? { problem }
        : {};
    await db.agentRun.update({
      select: { id: true },
      where: { id },
      data: {
        ...diagnostic,
        status,
        tools: meter.trace,
        elapsedMs: Math.max(0, +finishedAt - +now),
        finishedAt,
        inputTokens: meter.usage.input,
        cachedTokens: meter.usage.cached,
        outputTokens: meter.usage.output,
      },
    });
  }
}

export async function expireUsage(db: PrismaClient, now = new Date()) {
  const before = new Date(+now - 30 * 86400000);
  await db.agentRun.updateMany({
    where: { status: "running", startedAt: { lt: new Date(+now - 600000) } },
    data: {
      status: "abandoned",
      finishedAt: now,
      ...((await hasRunDiagnostics(db)) ? { problem: "abandoned" } : {}),
    },
  });
  await db.agentRun.deleteMany({
    where: { startedAt: { lt: before } },
    limit: 1000,
  });
  await db.agentBudget.deleteMany({
    where: { day: { lt: before } },
    limit: 1000,
  });
}
