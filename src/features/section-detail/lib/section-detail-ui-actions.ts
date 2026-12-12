import {
  dateTimeInputValue,
  initialHomeworkTimestampDraft,
} from "@/features/homeworks/lib/homework-timestamp-defaults";
import type { SubmitFunction } from "$app/forms";
import type {
  SectionDetailPageData,
  SectionHomework,
} from "./section-detail-controller-types";

export function createSectionDetailUiActions(input: {
  getSection: () => SectionDetailPageData["section"];
  getSelectedHomework: () => SectionHomework | null;
  setCreateHomeworkPublishedAt: (value: string) => void;
  setCreateHomeworkSubmissionDueAt: (value: string) => void;
  setCreateHomeworkSubmissionStartAt: (value: string) => void;
  setEditHomeworkMessage: (value: string) => void;
  setEditHomeworkPublishedAt: (value: string) => void;
  setEditHomeworkSubmissionDueAt: (value: string) => void;
  setEditHomeworkSubmissionStartAt: (value: string) => void;
  setEditingHomework: (value: boolean) => void;
  setHomeworkMessage: (value: string) => void;
  setShowCreateHomework: (value: boolean) => void;
  setShowSubscribeDialog: (value: boolean) => void;
  onSuccess?: (action: "subscribe" | "unsubscribe") => void;
  setSubscriptionPendingAction: (
    value: "subscribe" | "unsubscribe" | null,
  ) => void;
}) {
  function openCreateHomeworkDialog() {
    const draft = initialHomeworkTimestampDraft();
    input.setCreateHomeworkPublishedAt(draft.publishedAt);
    input.setCreateHomeworkSubmissionStartAt(draft.submissionStartAt);
    input.setCreateHomeworkSubmissionDueAt(draft.submissionDueAt);
    input.setHomeworkMessage("");
    input.setShowCreateHomework(true);
  }

  function closeCreateHomeworkDialog() {
    input.setShowCreateHomework(false);
    input.setHomeworkMessage("");
  }

  function startEditHomework() {
    const selectedHomework = input.getSelectedHomework();
    if (!selectedHomework) return;
    input.setEditHomeworkPublishedAt(
      dateTimeInputValue(selectedHomework.publishedAt),
    );
    input.setEditHomeworkSubmissionStartAt(
      dateTimeInputValue(selectedHomework.submissionStartAt),
    );
    input.setEditHomeworkSubmissionDueAt(
      dateTimeInputValue(selectedHomework.submissionDueAt),
    );
    input.setEditHomeworkMessage("");
    input.setEditingHomework(true);
  }

  function cancelEditHomework() {
    input.setEditingHomework(false);
    input.setEditHomeworkMessage("");
  }

  function semesterDate(kind: "start" | "end") {
    const { semester } = input.getSection();
    return kind === "start" ? semester?.startDate : semester?.endDate;
  }

  function subscriptionAction(
    action: "subscribe" | "unsubscribe",
  ): SubmitFunction {
    return () => {
      input.setSubscriptionPendingAction(action);
      return async ({ result, update }) => {
        try {
          await update({ navigate: false, reset: false });
          if (result.type === "success" && action === "subscribe") {
            input.setShowSubscribeDialog(false);
          }
          if (result.type === "success" || result.type === "redirect")
            input.onSuccess?.(action);
        } finally {
          input.setSubscriptionPendingAction(null);
        }
      };
    };
  }

  return {
    cancelEditHomework,
    closeCreateHomeworkDialog,
    closeSubscribeDialog: () => input.setShowSubscribeDialog(false),
    openCreateHomeworkDialog,
    openSubscribeDialog: () => input.setShowSubscribeDialog(true),
    semesterDate,
    startEditHomework,
    subscriptionAction,
  };
}
