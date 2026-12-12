import type { WorkspaceControllerState } from "../workspace-controller-default-state";
import type { TodoItem } from "../workspace-controller-types";
import { deleteTodoById, updateTodoCompletion } from "./api";
import { replaceTodoById } from "./state";

type TodoActionsCopy = {
  saveFailed: string;
  delete: string;
  markComplete: string;
  markIncomplete: string;
};

export function createWorkspaceTodoActions(input: {
  state: Pick<
    WorkspaceControllerState,
    "editingTodo" | "selectedTodo" | "todoSavingById" | "todoActionError"
  >;
  getTodoItems: () => TodoItem[];
  getTodosCopy: () => TodoActionsCopy;
  onSuccess?: (action: "complete" | "uncomplete" | "delete") => void;
  setTodoItems: (value: TodoItem[]) => void;
}) {
  const { state } = input;
  function setTodoSaving(todoId: string, saving: boolean) {
    state.todoSavingById = { ...state.todoSavingById, [todoId]: saving };
  }

  function updateLocalTodo(nextTodo: TodoItem) {
    input.setTodoItems(replaceTodoById(input.getTodoItems(), nextTodo));
    if (state.selectedTodo?.id === nextTodo.id) state.selectedTodo = nextTodo;
    if (state.editingTodo?.id === nextTodo.id) state.editingTodo = nextTodo;
  }

  async function toggleTodoCompletion(todo: TodoItem) {
    if (state.todoSavingById[todo.id]) return;
    const nextTodo = { ...todo, completed: !todo.completed };
    state.todoActionError = "";
    setTodoSaving(todo.id, true);
    updateLocalTodo(nextTodo);
    try {
      await updateTodoCompletion({
        completed: nextTodo.completed,
        fallbackMessage: input.getTodosCopy().saveFailed,
        todoId: todo.id,
      });
      input.onSuccess?.(nextTodo.completed ? "complete" : "uncomplete");
    } catch (error) {
      updateLocalTodo(todo);
      state.todoActionError =
        error instanceof Error
          ? error.message
          : input.getTodosCopy().saveFailed;
    } finally {
      setTodoSaving(todo.id, false);
    }
  }

  async function deleteTodo(todo: TodoItem) {
    if (state.todoSavingById[todo.id]) return;
    const previousItems = input.getTodoItems();
    state.todoActionError = "";
    setTodoSaving(todo.id, true);
    input.setTodoItems(
      input.getTodoItems().filter((item) => item.id !== todo.id),
    );
    state.selectedTodo = null;
    try {
      await deleteTodoById({
        fallbackMessage: input.getTodosCopy().saveFailed,
        todoId: todo.id,
      });
      input.onSuccess?.("delete");
    } catch (error) {
      input.setTodoItems(previousItems);
      state.selectedTodo = todo;
      state.todoActionError =
        error instanceof Error
          ? error.message
          : input.getTodosCopy().saveFailed;
    } finally {
      setTodoSaving(todo.id, false);
    }
  }

  return {
    deleteTodo,
    toggleTodoCompletion,
  };
}
