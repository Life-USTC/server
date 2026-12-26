import { timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { RouteBodyTooLargeError } from "@/lib/api/route-body-limit";
import { BudgetExceeded, measured } from "./accounting";
import type { AgentMeter } from "./meter";

export type Channel = {
  scope: "shared" | "direct";
  lane: string;
  turn: string;
};
export type ChannelRun = Channel & {
  key: string;
  signal: AbortSignal;
  meter: AgentMeter;
  transport?: typeof fetch;
};
export class InvalidEnvelope extends Error {}
type Options = {
  secret?: string;
  campusSecret?: string;
  key?: string;
  db: PrismaClient;
  transport?: typeof fetch;
};
type Task = {
  purpose: "chat" | "compact" | "inspect" | "ocr" | "asr" | "file";
  run: (input: ChannelRun) => Promise<object>;
};
function reply(status: number, value: object) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Cloudflare-CDN-Cache-Control": "no-store",
    },
  });
}
function same(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// This is a channel credential. No Web session, account ID, access token or
// permission assertion is accepted in the contract. The host is the only
// place where a personal capability can be authorized and executed.
export async function qqChannel(
  request: Request,
  options: Options,
  prepare: (channel: Channel) => Promise<Task>,
) {
  const { secret, key, campusSecret, db, transport } = options;
  if (
    !key ||
    !secret ||
    secret.length < 32 ||
    same(secret, key) ||
    (campusSecret && same(secret, campusSecret))
  )
    return reply(503, { error: "disabled" });
  const h = request.headers;
  if (!same(h.get("x-qq-agent-key") ?? "", secret))
    return reply(401, { error: "unauthorized" });
  const scope = h.get("x-qq-scope");
  const lane = h.get("x-qq-lane") ?? "";
  const turn = h.get("x-qq-turn") ?? "";
  if (
    (scope !== "shared" && scope !== "direct") ||
    !/^[a-f0-9]{64}$/.test(lane) ||
    !/^[a-f0-9]{64}$/.test(turn) ||
    h.get("x-qq-version") !== "1"
  )
    return reply(400, { error: "invalid_input" });
  const channel: Channel = { scope, lane, turn };
  let task: Task;
  try {
    task = await prepare(channel);
  } catch (e) {
    return reply(e instanceof RouteBodyTooLargeError ? 413 : 400, {
      error: "invalid_input",
    });
  }
  const media = ["ocr", "asr", "file"].includes(task.purpose);
  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(media ? 150000 : 60000),
  ]);
  try {
    const result = await measured(
      db,
      {
        purpose: `qq_${task.purpose}`,
        version: 1,
        model: media ? `deepseek-${task.purpose}` : undefined,
        budgets: [
          { bucket: "qq", limit: 5000 },
          { bucket: `qq:${scope}:${lane}`, limit: 200 },
          { bucket: `qq:${scope}:${lane}:${turn}`, limit: 24 },
          ...(media ? [{ bucket: "qq:media", limit: 500 }] : []),
        ],
      },
      (meter) => task.run({ ...channel, signal, meter, key, transport }),
    );
    return reply(200, result);
  } catch (e) {
    if (e instanceof BudgetExceeded)
      return reply(429, { error: "budget_exceeded" });
    if (e instanceof InvalidEnvelope)
      return reply(400, { error: "invalid_input" });
    return reply(signal.aborted ? 504 : 502, { error: "agent_unavailable" });
  }
}
