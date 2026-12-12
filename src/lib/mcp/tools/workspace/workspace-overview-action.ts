import { getCompactOverview } from "@/features/workspace/server/compact-overview-read-model";
import { DEFAULT_LOCALE, isAppLocale } from "@/i18n/config";
import type { AnchorTimeInput } from "@/lib/mcp/tools/_shared/helper-schemas";
import {
  getUserId,
  jsonToolResult,
  type McpModeInput,
  parseOptionalMcpDate,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import {
  buildMyOverviewCompactPayload,
  buildMyOverviewFullPayload,
} from "./workspace-overview-response";

type ToolExtra = { http?: { authInfo?: Parameters<typeof getUserId>[0] } };

export async function getMyOverviewAction(
  {
    locale,
    atTime,
    homeworkWindowDays,
    limit,
    mode,
  }: {
    locale: string;
    atTime?: AnchorTimeInput;
    homeworkWindowDays?: number;
    limit?: number;
    mode?: McpModeInput;
  },
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const userId = getUserId(extra.http?.authInfo);
  const atTimeDate = parseOptionalMcpDate("atTime", atTime, {
    dateOnlyAsShanghaiStart: true,
  });
  if (!atTimeDate.ok) {
    return atTimeDate.result;
  }

  const overview = await getCompactOverview(userId, {
    ...(atTimeDate.value ? { atTime: atTimeDate.value } : {}),
    homeworkWindowDays,
    limit,
    locale: isAppLocale(locale) ? locale : DEFAULT_LOCALE,
  });

  return jsonToolResult(
    resolvedMode === "full"
      ? buildMyOverviewFullPayload(overview)
      : buildMyOverviewCompactPayload(overview),
    {
      mode: resolvedMode,
    },
  );
}
