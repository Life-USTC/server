import { isRecord } from "@/lib/is-record";
import { compactMcpPayload } from "@/lib/mcp/compact-dispatch";
import { resolveMcpMode } from "./helper-schemas";

function toStructuredContent(
  value: unknown,
): Record<string, unknown> & { success: boolean } {
  if (isRecord(value)) {
    return {
      ...value,
      success: typeof value.success === "boolean" ? value.success : true,
    };
  }
  return { success: true, result: value };
}

export function jsonToolResult(
  value: unknown,
  options?: { mode?: "default" | "full" },
) {
  const mode = resolveMcpMode(options?.mode);
  const payload = mode === "full" ? value : compactMcpPayload(value);
  // The tool adapter validates and encodes this payload for the transport.
  return { structuredContent: toStructuredContent(payload), content: [] };
}
