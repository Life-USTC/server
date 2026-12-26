import { timingSafeEqual } from "node:crypto";
import { readJsonBodyWithinLimit } from "@/lib/api/route-body-limit";
import { type CampusData, campus, requestSchema } from "./campus";

export async function handleAgent(
  request: Request,
  data: CampusData,
  secret?: string,
  key?: string,
) {
  const reply = (status: number, value: unknown) =>
    Response.json(value, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!secret || !key) return reply(503, { error: "disabled" });
  const supplied = Buffer.from(request.headers.get("x-campus-agent-key") ?? "");
  const expected = Buffer.from(secret);
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return reply(401, { error: "unauthorized" });
  const parsed = requestSchema.safeParse(
    await readJsonBodyWithinLimit(request, 8192).catch(() => null),
  );
  if (!parsed.success) return reply(400, { error: "invalid_input" });
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)]);
  try {
    const result = await campus(parsed.data, data, key, signal);
    return result ? reply(200, result) : reply(404, { error: "not_found" });
  } catch {
    return reply(signal.aborted ? 504 : 502, { error: "agent_unavailable" });
  }
}
