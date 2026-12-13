import {
  applyHomeworkCompletionResult,
  type HomeworkCompletionResult,
} from "@/features/homeworks/lib/homework-completion-client";
import type { SectionHomework } from "./section-detail-controller-types";

export function applySectionHomeworkCompletion(input: {
  homeworks: SectionHomework[];
  homeworkId: string | number;
  result: HomeworkCompletionResult;
  selectedHomework: SectionHomework | null;
}) {
  const homeworks = input.homeworks.map((item) =>
    item.id === input.homeworkId
      ? applyHomeworkCompletionResult(item, input.result)
      : item,
  );

  return {
    homeworks,
    selectedHomework:
      input.selectedHomework?.id === input.homeworkId
        ? applyHomeworkCompletionResult(input.selectedHomework, input.result)
        : input.selectedHomework,
  };
}

export function removeSectionHomework(input: {
  deletedId: string | number;
  homeworks: SectionHomework[];
  selectedHomework: SectionHomework | null;
}) {
  return {
    homeworks: input.homeworks.filter((item) => item.id !== input.deletedId),
    selectedHomework:
      input.selectedHomework?.id === input.deletedId
        ? null
        : input.selectedHomework,
  };
}
