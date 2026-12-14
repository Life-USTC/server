import { fail } from "@sveltejs/kit";
import { getMessages } from "@/i18n/messages.server";
import { resolveSessionUserId } from "@/lib/auth/api-auth";
import { matchesFormViewer } from "@/lib/auth/form-viewer";
import { parseInteger } from "@/lib/integers";
import type { FeatureOperationContext } from "@/lib/metrics/feature-operation";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type { WorkspacePageLoadEvent } from "./workspace-page-load-types";

export type WorkspaceActionEvent = Pick<
  WorkspacePageLoadEvent,
  "locals" | "request"
>;

export async function readWorkspaceDraft(
  { locals, request }: WorkspaceActionEvent,
  operation?: FeatureOperationContext,
) {
  const userId = await resolveSessionUserId(request);
  if (operation) {
    operation.authMode = userId ? "session" : "anonymous";
    operation.userId = userId;
  }
  const messages = getMessages(locals.locale);
  const { editor } = messages;
  if (!userId) return fail(401, { error: editor.draftSignedOut });

  const form = await request.formData();
  if (!matchesFormViewer(form, userId)) {
    return fail(409, {
      error: form.has("expectedUserId")
        ? editor.draftAccountChanged
        : editor.draftOutdated,
    });
  }
  return { form, userId, messages };
}

export function workspaceHomeworkItem(homework: {
  completionRequired?: boolean;
  id: string;
  publishedAt: Date | null;
  section: {
    course: { namePrimary: string | null } | null;
    jwId: number | null;
  } | null;
  submissionDueAt: Date | null;
  submissionStartAt: Date | null;
  title: string;
  homeworkCompletions?: Array<unknown>;
}) {
  return {
    completed: (homework.homeworkCompletions?.length ?? 0) > 0,
    completionRequired: homework.completionRequired !== false,
    id: homework.id,
    title: homework.title,
    publishedAt: homework.publishedAt,
    submissionStartAt: homework.submissionStartAt,
    submissionDueAt: homework.submissionDueAt,
    section: homework.section
      ? {
          jwId: homework.section.jwId,
          course: {
            namePrimary: homework.section.course?.namePrimary ?? null,
          },
        }
      : null,
  };
}

export function calendarDateKey(value: Date | string | null | undefined) {
  return value ? shanghaiDayjs(value).format("YYYY-MM-DD") : null;
}

export function parsePositiveCalendarSemester(value: string | null) {
  const parsed = parseInteger(value);
  return parsed !== null && parsed > 0 ? parsed : undefined;
}
