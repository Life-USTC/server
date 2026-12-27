import type { AuthInfo } from "@modelcontextprotocol/server";
import * as z from "zod";
import {
  homeworkDateFields,
  homeworkDescriptionInputSchema,
  homeworkFlags,
  homeworkTitleSchema,
} from "@/features/homeworks/lib/homework-schema";
import { MCP_HOMEWORK_STYLE_GUIDE } from "@/features/homeworks/lib/homework-style-guide";
import { createHomeworkForSection } from "@/features/homeworks/server/homework-create";
import {
  type HomeworkDates,
  homeworkDates,
  submissionWindowError,
} from "@/features/homeworks/server/homework-dates";
import {
  deleteHomework,
  updateHomework,
} from "@/features/homeworks/server/homework-mutations";
import { requireHomeworkItemById } from "@/features/homeworks/server/homework-read-model";
import { attributionFromMcpAuthInfo } from "@/lib/audit/principal-attribution";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  getUserId,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  parseOptionalFieldDate,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { sectionNotFoundToolResult } from "@/lib/mcp/tools/_shared/section-tool-shared";

function writer(auth?: AuthInfo) {
  return {
    userId: getUserId(auth),
    audit: auth ? (attributionFromMcpAuthInfo(auth) ?? undefined) : undefined,
  };
}

function parseDates(input: HomeworkDates<string>) {
  const dates: HomeworkDates<Date> = {};
  for (const key of homeworkDates) {
    if (input[key] === undefined) continue;
    const parsed = parseOptionalFieldDate(key, input[key]);
    if (!parsed.ok) return parsed;
    dates[key] = parsed.value;
  }
  return { ok: true as const, dates };
}

function failure(
  result: { error: string; reason?: string | null; message?: string },
  action: "creating" | "updating" | "deleting",
  mode: ReturnType<typeof resolveMcpMode>,
) {
  const { error } = result;
  const reply = { success: false, error };
  switch (error) {
    case "suspended":
      return jsonToolResult(
        { ...reply, message: "Suspended", reason: result.reason ?? null },
        { mode },
      );
    case "not_found":
      return jsonToolResult(
        {
          ...reply,
          message: "Homework not found",
          hint: `Use community_section_homework_list or workspace_homework_list to confirm the homeworkId before ${action} it.`,
        },
        { mode },
      );
    default:
      return jsonToolResult(
        {
          ...reply,
          message:
            result.message ??
            (error === "no_changes"
              ? "No changes"
              : error === "deleted"
                ? "Homework deleted"
                : "Forbidden"),
        },
        { mode },
      );
  }
}

export function registerHomeworkWriteTools(server: McpToolRegistrar) {
  const fields = {
    description: homeworkDescriptionInputSchema,
    ...homeworkFlags,
    ...homeworkDateFields,
    locale: mcpLocaleInputSchema,
    mode: mcpModeInputSchema,
  };
  const id = z.string().trim().min(1);
  server.registerTool(
    "community_section_homework_create",
    {
      description:
        "Create a homework under one section by section JW ID. Requires unsuspended signed-in user; does not mutate JW/import facts. " +
        MCP_HOMEWORK_STYLE_GUIDE,
      inputSchema: {
        sectionJwId: z.number().int().positive(),
        title: homeworkTitleSchema,
        ...fields,
      },
    },
    async (input, extra) => {
      const mode = resolveMcpMode(input.mode);
      const { userId, audit } = writer(extra.http?.authInfo);
      const parsed = parseDates(input);
      if (!parsed.ok) return parsed.result;
      const { submissionStartAt, submissionDueAt, publishedAt } = parsed.dates;
      const message = submissionWindowError(submissionStartAt, submissionDueAt);
      if (message)
        return jsonToolResult(
          { success: false, error: "invalid_dates", message },
          { mode },
        );
      const { sectionJwId, locale, title } = input;
      const result = await createHomeworkForSection(
        userId,
        {
          sectionJwId,
          title,
          description: input.description?.trim() || null,
          isMajor: input.isMajor === true,
          requiresTeam: input.requiresTeam === true,
          publishedAt: publishedAt ?? null,
          submissionStartAt: submissionStartAt ?? null,
          submissionDueAt: submissionDueAt ?? null,
        },
        audit,
      );
      if (!result.ok)
        return result.error === "not_found"
          ? sectionNotFoundToolResult(sectionJwId, mode)
          : failure(result, "creating", mode);
      const homeworkId = result.homework.id;
      const homework = await requireHomeworkItemById({
        homeworkId,
        locale,
        userId,
      });
      return jsonToolResult(
        { success: true, id: homeworkId, homework },
        { mode },
      );
    },
  );

  server.registerTool(
    "community_section_homework_update",
    {
      description:
        "Update a homework by ID and optionally replace/upsert its description. Requires collaborator permissions and unsuspended user. " +
        MCP_HOMEWORK_STYLE_GUIDE,
      inputSchema: {
        homeworkId: id,
        title: homeworkTitleSchema.optional(),
        ...fields,
      },
    },
    async (input, extra) => {
      const mode = resolveMcpMode(input.mode);
      const principal = writer(extra.http?.authInfo);
      const parsed = parseDates(input);
      if (!parsed.ok) return parsed.result;
      const { homeworkId, locale, title, description, isMajor, requiresTeam } =
        input;
      const result = await updateHomework({
        ...principal,
        homeworkId,
        update: { title, description, isMajor, requiresTeam, ...parsed.dates },
      });
      if (!result.ok) return failure(result, "updating", mode);
      const homework = await requireHomeworkItemById({
        homeworkId,
        locale,
        userId: principal.userId,
      });
      return jsonToolResult({ success: true, homework }, { mode });
    },
  );

  server.registerTool(
    "community_section_homework_delete",
    {
      description:
        "Delete a homework by ID. Requires the unsuspended signed-in creator. Administrator accounts cannot delete other users' homework through this tool; use the admin moderation surface.",
      inputSchema: { homeworkId: id, mode: mcpModeInputSchema },
    },
    async ({ homeworkId, mode: requestedMode }, extra) => {
      const mode = resolveMcpMode(requestedMode);
      const result = await deleteHomework({
        ...writer(extra.http?.authInfo),
        homeworkId,
      });
      if (!result.ok) return failure(result, "deleting", mode);
      return jsonToolResult(
        {
          success: true,
          deletedId: homeworkId,
          alreadyDeleted: result.alreadyDeleted,
        },
        { mode },
      );
    },
  );
}
