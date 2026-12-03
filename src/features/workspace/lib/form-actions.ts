import type { SubmitFunction } from "$app/forms";
import {
  actionResultError,
  validateCreateHomeworkForm,
  validateTodoForm,
} from "./forms";
import { todoSubmitAction } from "./todos/submit";
import type { WorkspaceControllerState } from "./workspace-controller-default-state";

type TodoCopy = Parameters<typeof validateTodoForm>[1];
type HomeworksCopy = Parameters<typeof validateCreateHomeworkForm>[1];

export function createWorkspaceFormSubmitActions(input: {
  state: WorkspaceControllerState;
  getHomeworksCopy: () => HomeworksCopy;
  getTodosCopy: () => TodoCopy;
  onSuccess?: (action: "createHomework" | "createTodo" | "updateTodo") => void;
}) {
  const { state } = input;
  const todoAction =
    (editing: boolean): SubmitFunction =>
    ({ cancel, formData }) => {
      const copy = input.getTodosCopy();
      return todoSubmitAction({
        actionResultError,
        fallbackMessage: copy.saveFailed,
        validate: (data) => validateTodoForm(data, copy),
        setError: (value) => {
          state[editing ? "editTodoError" : "createTodoError"] = value;
        },
        setPending: (value) => {
          state[editing ? "isUpdatingTodo" : "isCreatingTodo"] = value;
        },
        onClose: () => {
          if (editing) state.editingTodo = null;
          else state.showCreateTodo = false;
        },
        onSuccess: () =>
          input.onSuccess?.(editing ? "updateTodo" : "createTodo"),
      })({ cancel, formData });
    };
  const createHomeworkAction: SubmitFunction = ({ cancel, formData }) => {
    const copy = input.getHomeworksCopy();
    state.createHomeworkError = validateCreateHomeworkForm(formData, copy);
    if (state.createHomeworkError) {
      cancel();
      return;
    }
    state.isCreatingHomework = true;
    return async ({ result, update }) => {
      try {
        if (result.type === "failure") {
          state.createHomeworkError = actionResultError(
            result,
            copy.createFailed,
          );
          return;
        }
        await update({ navigate: false });
        input.onSuccess?.("createHomework");
      } finally {
        state.isCreatingHomework = false;
      }
    };
  };
  return {
    createHomeworkAction,
    createTodoAction: todoAction(false),
    updateTodoAction: todoAction(true),
  };
}
