import { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import { getAssistantWorkspaceNextClass } from "@/features/workspace/server/workspace-snapshot";
import type { AppLocale } from "@/i18n/config";
import type { AnchorTimeInput } from "@/lib/mcp/tools/_shared/helper-schemas";
import {
  getUserId,
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import {
  buildFullWorkspaceSnapshot,
  compactWorkspaceSnapshot,
} from "@/lib/mcp/tools/workspace/workspace-compact-summary";
import {
  summarizeWorkspaceCalendarEvent,
  summarizeWorkspaceCurrentSemester,
} from "@/lib/mcp/tools/workspace/workspace-summary-common";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  loadWorkspaceSnapshotForTool,
  parseOptionalWorkspaceAtTime,
} from "./workspace-tool-snapshot";

type ToolExtra = { http?: { authInfo?: Parameters<typeof getUserId>[0] } };
type McpModeInput = Parameters<typeof resolveMcpMode>[0];

function queryRange(from: Date, to: Date) {
  return {
    from: toShanghaiIsoString(from),
    to: toShanghaiIsoString(to),
    fromMs: from.getTime(),
    toMs: to.getTime(),
    timeZone: APP_TIME_ZONE,
  };
}

function eventTime(event: { at: string | Date | null; endsAt: string | null }) {
  return {
    endsAt: event.endsAt,
    atMs: event.at ? new Date(event.at).getTime() : null,
    endsAtMs: event.endsAt ? Date.parse(event.endsAt) : null,
  };
}

export async function getWorkspaceTool(
  {
    locale,
    mode,
    atTime,
  }: { locale: AppLocale; mode?: McpModeInput; atTime?: AnchorTimeInput },
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const loaded = await loadWorkspaceSnapshotForTool({
    atTime,
    extra,
    locale,
  });
  if (!loaded.ok) return loaded.result;
  const { snapshot } = loaded;
  if (resolvedMode === "full") {
    return jsonToolResult(buildFullWorkspaceSnapshot(snapshot), {
      mode: "full",
    });
  }
  return jsonToolResult(compactWorkspaceSnapshot(snapshot), {
    mode: "default",
  });
}

export async function getNextClassTool(
  {
    locale,
    mode,
    atTime,
  }: { locale: AppLocale; mode?: McpModeInput; atTime?: AnchorTimeInput },
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const parsedAtTime = parseOptionalWorkspaceAtTime(atTime);
  if (!parsedAtTime.ok) return parsedAtTime.result;
  const from = parsedAtTime.value ?? new Date();
  const to = new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
  const snapshot = await getAssistantWorkspaceNextClass({
    userId: getUserId(extra.http?.authInfo),
    locale,
    dateFrom: from,
    dateTo: to,
  });
  return jsonToolResult(
    {
      found: Boolean(snapshot.nextClass),
      nextClass: snapshot.nextClass
        ? {
            ...(resolvedMode === "full"
              ? snapshot.nextClass
              : summarizeWorkspaceCalendarEvent(snapshot.nextClass)),
            ...eventTime(snapshot.nextClass),
          }
        : null,
      currentSemester:
        resolvedMode === "full"
          ? snapshot.currentSemester
          : summarizeWorkspaceCurrentSemester(snapshot),
      range: queryRange(from, to),
      ...(!snapshot.nextClass
        ? {
            hint:
              locale === "zh-cn"
                ? "这七天未查到已订阅的课程。用 workspace_schedule_list 指定日期或 semesterId 查其他时段。"
                : "None of your saved sections has a class in this seven-day window. Use workspace_schedule_list with dates or semesterId for other periods.",
          }
        : {}),
    },
    { mode: resolvedMode },
  );
}

export async function getUpcomingDeadlinesTool(
  {
    dayLimit,
    atTime,
    page,
    limit,
    locale,
    mode,
  }: {
    dayLimit: number;
    atTime?: AnchorTimeInput;
    page: number;
    limit: number;
    locale: AppLocale;
    mode?: McpModeInput;
  },
  extra: ToolExtra,
) {
  const userId = getUserId(extra.http?.authInfo);
  const parsedAtTime = parseOptionalWorkspaceAtTime(atTime);
  if (!parsedAtTime.ok) return parsedAtTime.result;
  const now = parsedAtTime.value ?? new Date();
  const dateTo = new Date(now.getTime() + dayLimit * 24 * 60 * 60 * 1000);
  const resolvedMode = resolveMcpMode(mode);
  const events = await listUserCalendarEvents(userId, {
    locale,
    dateFrom: now,
    dateTo,
    eventWindowMode: "start",
    sectionContext: resolvedMode === "full" ? "full" : "compact",
    types: ["homework_due", "exam", "todo_due"],
  });
  const deadlines = events.filter(
    (event) =>
      event.type === "homework_due" ||
      event.type === "exam" ||
      event.type === "todo_due",
  );
  const {
    page: currentPage,
    pageSize,
    skip,
  } = normalizePagination({
    page,
    pageSize: limit,
  });
  const { data, pagination } = buildPaginatedResponse(
    deadlines.slice(skip, skip + pageSize),
    currentPage,
    pageSize,
    deadlines.length,
  );

  return jsonToolResult(
    {
      total: deadlines.length,
      range: queryRange(now, dateTo),
      deadlines: data.map((event) => ({
        ...(resolvedMode === "full"
          ? event
          : summarizeWorkspaceCalendarEvent(event)),
        ...eventTime(event),
      })),
      pagination,
      ...(currentPage < pagination.totalPages
        ? {
            hint:
              locale === "zh-cn"
                ? `下一页传 page=${currentPage + 1}，用 range.fromMs 作为 atTime 保持同一查询范围。`
                : `Pass page=${currentPage + 1} and reuse range.fromMs as atTime to keep the same window.`,
          }
        : {}),
    },
    { mode: resolvedMode },
  );
}
