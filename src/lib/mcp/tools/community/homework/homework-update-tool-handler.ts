import type { AuthInfo } from "@modelcontextprotocol/server";
import { updateHomework } from "@/features/homeworks/server/homework-mutations";
import { requireHomeworkItemById } from "@/features/homeworks/server/homework-read-model";
import { prepareHomeworkUpdate } from "@/features/homeworks/server/prepare-homework-update";
import { attributionFromMcpAuthInfo } from "@/lib/audit/principal-attribution";
import {
  getUserId,
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import {
  homeworkUpdateToolFailure,
  parseHomeworkUpdateDates,
  type UpdateHomeworkOnSectionArgs,
} from "./homework-update-input";

type ToolExtra = { http?: { authInfo?: AuthInfo } };

export async function updateHomeworkOnSectionTool(
  {
    homeworkId,
    title,
    description,
    isMajor,
    requiresTeam,
    publishedAt,
    submissionStartAt,
    submissionDueAt,
    locale,
    mode,
  }: UpdateHomeworkOnSectionArgs,
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const userId = getUserId(extra.http?.authInfo);
  const audit = extra.http?.authInfo
    ? (attributionFromMcpAuthInfo(extra.http?.authInfo) ?? undefined)
    : undefined;

  const parsedDates = parseHomeworkUpdateDates({
    publishedAt,
    submissionDueAt,
    submissionStartAt,
  });
  if (!parsedDates.ok) {
    return parsedDates.result;
  }

  const prepared = prepareHomeworkUpdate({
    dates: parsedDates.value,
    description,
    hasDescription: description !== undefined,
    isMajor,
    requiresTeam,
    title,
  });
  if (!prepared.ok) {
    return homeworkUpdateToolFailure(
      prepared.error === "no_changes" ? "No changes" : prepared.message,
      resolvedMode,
      prepared.error,
    );
  }

  const result = await updateHomework({
    audit,
    homeworkId,
    update: prepared.update,
    userId,
  });
  if (!result.ok) {
    if (result.error === "date") {
      return homeworkUpdateToolFailure(
        result.message,
        resolvedMode,
        result.error,
      );
    }
    if (result.error === "no_changes") {
      return jsonToolResult(
        { success: false, error: result.error, message: "No changes" },
        { mode: resolvedMode },
      );
    }
    if (result.error === "not_found") {
      return jsonToolResult(
        {
          success: false,
          error: result.error,
          message: "Homework not found",
          hint: "Use community_section_homework_list or workspace_homework_list to confirm the homeworkId before updating it.",
        },
        { mode: resolvedMode },
      );
    }
    if (result.error === "suspended") {
      return jsonToolResult(
        {
          success: false,
          error: result.error,
          message: "Suspended",
          reason: "reason" in result ? (result.reason ?? null) : null,
        },
        { mode: resolvedMode },
      );
    }
    if (result.error === "forbidden") {
      return jsonToolResult(
        { success: false, error: result.error, message: "Forbidden" },
        { mode: resolvedMode },
      );
    }
    return jsonToolResult(
      { success: false, error: result.error, message: "Homework deleted" },
      { mode: resolvedMode },
    );
  }

  const homeworkItem = await requireHomeworkItemById({
    homeworkId,
    locale,
    userId,
  });

  return jsonToolResult(
    { success: true, homework: homeworkItem },
    { mode: resolvedMode },
  );
}
