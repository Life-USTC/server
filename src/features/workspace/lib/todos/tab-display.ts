import { workspaceDeadlineLabels } from "../date-formatters";
import type {
  WorkspaceCopy,
  WorkspaceSectionCopy,
  WorkspaceTodoItem,
  WorkspaceTodosCopy,
} from "../workspace-controller-types";
import {
  todoActionLabel as buildTodoActionLabel,
  todoStatus as buildTodoStatus,
} from "./display";

export function createTodoTabDisplayActions({
  workspaceCopy,
  locale,
  referenceDate,
  sectionCopy,
  todosCopy,
}: {
  workspaceCopy: Pick<WorkspaceCopy, "completedStatus" | "pendingStatus">;
  locale: string;
  referenceDate: Date | string;
  sectionCopy: Pick<WorkspaceSectionCopy, "dateTBD">;
  todosCopy: WorkspaceTodosCopy;
}) {
  return {
    ...workspaceDeadlineLabels(referenceDate, locale, sectionCopy.dateTBD),
    todoActionLabel: (todo: WorkspaceTodoItem) =>
      buildTodoActionLabel(todo, {
        markIncomplete: String(todosCopy.markIncomplete),
        markComplete: String(todosCopy.markComplete),
      }),
    todoStatus: (todo: WorkspaceTodoItem) =>
      buildTodoStatus(todo, {
        completed: workspaceCopy.completedStatus,
        pending: workspaceCopy.pendingStatus,
      }),
  };
}

export type TodoDisplay = ReturnType<typeof createTodoTabDisplayActions>;
