import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { expireUsage, measured } from "./accounting";

function ledger(available: boolean) {
  let reads = 0;
  const creates: Prisma.AgentRunCreateArgs[] = [];
  const updates: Prisma.AgentRunUpdateArgs[] = [];
  const expirations: Prisma.AgentRunUpdateManyArgs[] = [];
  const db = {
    $transaction: async (transaction: (tx: unknown) => Promise<unknown>) =>
      transaction(db),
    $queryRaw: async () => {
      reads++;
      return [{ available }];
    },
    agentRun: {
      create: async (args: Prisma.AgentRunCreateArgs) => creates.push(args),
      update: async (args: Prisma.AgentRunUpdateArgs) => updates.push(args),
      updateMany: async (args: Prisma.AgentRunUpdateManyArgs) =>
        expirations.push(args),
      deleteMany: async () => {},
    },
    agentBudget: { deleteMany: async () => {} },
  };
  return {
    db: db as unknown as PrismaClient,
    creates,
    updates,
    expirations,
    reads: () => reads,
  };
}

const run = {
  id: "run-1",
  purpose: "publication",
  version: 1,
  revisionId: "revision-1",
  budgets: [],
};

test("correlate failed publication attempts and store only a bounded problem code", async () => {
  const { db, creates, updates, reads } = ledger(true);
  const error = new DOMException("private prompt", "TimeoutError");
  await assert.rejects(
    measured(db, run, async (meter) => {
      meter.trace.push("search_events");
      meter.usage.input = 128;
      throw error;
    }),
    (value: unknown) => value === error,
  );
  assert.equal(creates[0]?.data.revisionId, run.revisionId);
  assert.deepEqual(creates[0]?.select, { id: true });
  assert.deepEqual(updates[0]?.select, { id: true });
  assert.equal(updates[0]?.data.status, "failed");
  assert.equal(updates[0]?.data.problem, "timeout");
  assert.equal(updates[0]?.data.inputTokens, 128);
  assert.deepEqual(updates[0]?.data.tools, ["search_events"]);
  assert.ok(!JSON.stringify(updates).includes("private prompt"));
  assert.equal(reads(), 1);
  await assert.rejects(
    measured(db, run, async () => {
      throw Error("Invalid campus interval");
    }),
  );
  assert.equal(updates[1]?.data.problem, "invalid_schedule");
});

test("use only the original ledger fields before the observability migration", async () => {
  const { db, creates, updates, reads, expirations } = ledger(false);
  await assert.rejects(
    measured(db, run, async () => {
      throw Error("private provider response");
    }),
  );
  await expireUsage(db);
  assert.equal(reads(), 2);
  assert.ok(!Object.hasOwn(creates[0]?.data ?? {}, "revisionId"));
  assert.ok(!Object.hasOwn(updates[0]?.data ?? {}, "problem"));
  assert.ok(!Object.hasOwn(expirations[0]?.data ?? {}, "problem"));
  assert.equal(expirations[0]?.data.status, "abandoned");
});

test("record a generic failure for private content and abandon expired runs", async () => {
  const { db, creates, updates, reads, expirations } = ledger(true);
  await assert.rejects(
    measured(
      db,
      { ...run, purpose: "web", revisionId: undefined },
      async () => {
        throw Error("private provider response");
      },
    ),
  );
  const now = new Date("2026-12-28T00:00:00Z");
  await expireUsage(db, now);
  assert.equal(reads(), 2);
  assert.ok(!Object.hasOwn(creates[0]?.data ?? {}, "revisionId"));
  assert.equal(updates[0]?.data.problem, "analysis");
  assert.deepEqual(expirations[0]?.data, {
    status: "abandoned",
    problem: "abandoned",
    finishedAt: now,
  });
});
