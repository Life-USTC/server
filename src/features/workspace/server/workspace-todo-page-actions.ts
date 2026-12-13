import { fail, redirect } from "@sveltejs/kit";
import {
  createTodo,
  updateOwnedTodo,
} from "@/features/todos/server/todo-service";
import { getWorkspaceUserId } from "@/features/workspace/server/workspace-page-server";
import { getMessages } from "@/i18n/messages.server";
import { parseTodoForm } from "../lib/todos/form";
import type { WorkspacePageLoadEvent } from "./workspace-page-load-types";

type WorkspaceActionEvent = Pick<WorkspacePageLoadEvent, "locals" | "request">;

export async function createTodoWorkspaceAction({
  locals,
  request,
}: WorkspaceActionEvent) {
  const copy = getMessages(locals.locale).todos;
  const userId = await getWorkspaceUserId(request);
  if (!userId) return fail(401, { error: copy.saveFailed });

  const { todo, error } = parseTodoForm(
    await request.formData(),
    copy,
    "create",
  );
  if (!todo?.title)
    return fail(400, { error: error ?? copy.errorTitleRequired });

  await createTodo({ userId, ...todo, title: todo.title });
  throw redirect(303, "/workspace/todos");
}

export async function updateTodoWorkspaceAction({
  locals,
  request,
}: WorkspaceActionEvent) {
  const copy = getMessages(locals.locale).todos;
  const userId = await getWorkspaceUserId(request);
  if (!userId) return fail(401, { error: copy.saveFailed });

  const form = await request.formData();
  const { todo, error } = parseTodoForm(form, copy, "update");
  if (!todo) return fail(400, { error });

  const id = String(form.get("id") ?? "").trim();
  if (!id) return fail(400, { error: copy.saveFailed });

  const result = await updateOwnedTodo({ id, userId, data: todo });
  if (!result.ok) return fail(400, { error: copy.saveFailed });
  throw redirect(303, "/workspace/todos");
}
