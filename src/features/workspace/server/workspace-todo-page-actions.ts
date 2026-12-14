import { fail, redirect } from "@sveltejs/kit";
import {
  createTodo,
  updateOwnedTodo,
} from "@/features/todos/server/todo-service";
import { parseTodoForm } from "../lib/todos/form";
import {
  readWorkspaceDraft,
  type WorkspaceActionEvent,
} from "./workspace-page-server";

export async function createTodoWorkspaceAction(event: WorkspaceActionEvent) {
  const draft = await readWorkspaceDraft(event);
  if ("status" in draft) return draft;
  const { form, userId } = draft;
  const copy = draft.messages.todos;
  const { todo, error } = parseTodoForm(form, copy, "create");
  if (!todo?.title)
    return fail(400, { error: error ?? copy.errorTitleRequired });

  await createTodo({ userId, ...todo, title: todo.title });
  throw redirect(303, "/workspace/todos");
}

export async function updateTodoWorkspaceAction(event: WorkspaceActionEvent) {
  const draft = await readWorkspaceDraft(event);
  if ("status" in draft) return draft;
  const { form, userId } = draft;
  const copy = draft.messages.todos;
  const { todo, error } = parseTodoForm(form, copy, "update");
  if (!todo) return fail(400, { error });

  const id = String(form.get("id") ?? "").trim();
  if (!id) return fail(400, { error: copy.saveFailed });

  const result = await updateOwnedTodo({ id, userId, data: todo });
  if (!result.ok) return fail(400, { error: copy.saveFailed });
  throw redirect(303, "/workspace/todos");
}
