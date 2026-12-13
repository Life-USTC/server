import {
  TODO_CONTENT_MAX_LENGTH,
  TODO_TITLE_MAX_LENGTH,
} from "@/features/todos/lib/todo-limits";
import { isTodoPriorityValue } from "@/features/todos/lib/todo-priority";
import { parseDateInput } from "@/lib/time/parse-date-input";
import type { WorkspaceTodosCopy } from "../workspace-controller-types";

export function parseTodoForm(
  form: FormData,
  copy: WorkspaceTodosCopy,
  mode: "create" | "update",
) {
  const rawTitle = form.get("title");
  const rawContent = form.get("content");
  if (
    (rawTitle !== null && typeof rawTitle !== "string") ||
    (rawContent !== null && typeof rawContent !== "string")
  ) {
    return { error: copy.saveFailed };
  }

  const title = rawTitle?.trim();
  const content = rawContent?.trim();
  if (title === "") return { error: copy.errorTitleRequired };
  if (title && title.length > TODO_TITLE_MAX_LENGTH) {
    return { error: copy.errorTitleTooLong };
  }
  if (content && content.length > TODO_CONTENT_MAX_LENGTH) {
    return { error: copy.errorContentTooLong };
  }
  const dueAt = parseDateInput(form.get("dueAt"));
  if (dueAt === undefined) return { error: copy.errorInvalidDueAt };
  let priority = form.get("priority") ?? undefined;
  // Older create forms use a blank selection to request the default.
  if (mode === "create" && priority === "") priority = undefined;
  if (
    priority !== undefined &&
    (typeof priority !== "string" || !isTodoPriorityValue(priority))
  ) {
    return { error: copy.errorInvalidPriority };
  }

  return {
    todo: {
      title,
      content,
      dueAt: form.has("dueAt") ? dueAt : undefined,
      priority,
    },
  };
}
