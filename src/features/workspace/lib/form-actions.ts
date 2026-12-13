import type { SubmitFunction } from "$app/forms";
import { actionResultError, validateCreateHomeworkForm } from "./forms";
import type { WorkspaceControllerState } from "./workspace-controller-default-state";

type HomeworksCopy = Parameters<typeof validateCreateHomeworkForm>[1];

export function createHomeworkSubmitAction(input: {
  state: WorkspaceControllerState;
  getHomeworksCopy: () => HomeworksCopy;
  onSuccess: () => void;
}): SubmitFunction {
  const { state } = input;
  return ({ cancel, formData }) => {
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
        input.onSuccess();
      } finally {
        state.isCreatingHomework = false;
      }
    };
  };
}
