import { getAssistantWorkspaceSnapshot } from "@/features/workspace/server/workspace-snapshot";
import type { AppLocale } from "@/i18n/config";
import type { AnchorTimeInput } from "@/lib/mcp/tools/_shared/helper-schemas";
import {
  getUserId,
  parseOptionalMcpDate,
} from "@/lib/mcp/tools/_shared/helpers";

type ToolExtra = { http?: { authInfo?: Parameters<typeof getUserId>[0] } };

export function parseOptionalWorkspaceAtTime(
  atTime: AnchorTimeInput | undefined,
) {
  return parseOptionalMcpDate("atTime", atTime, {
    dateOnlyAsShanghaiStart: true,
  });
}

export async function loadWorkspaceSnapshotForTool({
  atTime,
  extra,
  locale,
}: {
  atTime?: AnchorTimeInput;
  extra: ToolExtra;
  locale: AppLocale;
}) {
  const parsedAtTime = parseOptionalWorkspaceAtTime(atTime);
  if (!parsedAtTime.ok) return parsedAtTime;
  return {
    ok: true as const,
    snapshot: await getAssistantWorkspaceSnapshot({
      userId: getUserId(extra.http?.authInfo),
      locale,
      atTime: parsedAtTime.value,
    }),
  };
}
