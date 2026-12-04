import { beforeEach, expect, it, vi } from "vitest";
import { createWorkspaceTodoActions } from "@/features/workspace/lib/todos/actions";
import { createWorkspaceControllerDefaultState } from "@/features/workspace/lib/workspace-controller-default-state";
import type { TodoItem } from "@/features/workspace/lib/workspace-controller-types";
import { createDeferred } from "../../../shared/deferred";

const { update, remove } = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/features/workspace/lib/todos/api", () => ({
  updateTodoCompletion: update,
  deleteTodoById: remove,
}));
beforeEach(() => vi.resetAllMocks());

function arrange() {
  const todo: TodoItem = {
    id: "todo-1",
    title: "Study",
    completed: false,
    priority: "medium",
  };
  let items = [todo];
  const state = createWorkspaceControllerDefaultState();
  state.selectedTodo = todo;
  state.editingTodo = todo;
  const actions = createWorkspaceTodoActions({
    state,
    getTodoItems: () => items,
    setTodoItems: (next) => {
      items = next;
    },
    getTodosCopy: () => ({
      saveFailed: "Save failed",
      delete: "Delete",
      markComplete: "Complete",
      markIncomplete: "Incomplete",
    }),
  });
  return { actions, state, todo, items: () => items };
}

it("optimistically updates list and open dialogs, prevents duplicate writes, and rolls all views back on failure", async () => {
  const { actions, state, todo, items } = arrange();
  const pending = createDeferred<void>();
  update.mockReturnValue(pending.promise);
  const work = actions.toggleTodoCompletion(todo);
  expect(items()[0].completed).toBe(true);
  expect(state.selectedTodo?.completed).toBe(true);
  expect(state.editingTodo?.completed).toBe(true);
  await actions.toggleTodoCompletion(todo);
  expect(update).toHaveBeenCalledOnce();
  pending.reject(new Error("Offline"));
  await work;
  expect(items()).toEqual([todo]);
  expect(state.selectedTodo).toEqual(todo);
  expect(state.editingTodo).toEqual(todo);
  expect(state.todoActionError).toBe("Offline");
  expect(state.todoSavingById[todo.id]).toBe(false);
});

it.each([true, false])(
  "deletes an item and restores the original selection only when the request fails: %s",
  async (fails) => {
    const { actions, state, todo, items } = arrange();
    if (fails) remove.mockRejectedValue(new Error("Not allowed"));
    else remove.mockResolvedValue(undefined);
    await actions.deleteTodo(todo);
    expect(items()).toEqual(fails ? [todo] : []);
    expect(state.selectedTodo).toEqual(fails ? todo : null);
    expect(state.todoSavingById[todo.id]).toBe(false);
    expect(state.todoActionError).toBe(fails ? "Not allowed" : "");
  },
);
