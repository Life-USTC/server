import { dateTimeInputValue } from "@/features/homeworks/lib/homework-timestamp-defaults";
import type { SubmitFunction } from "$app/forms";
import type {
  SectionDetailPageData,
  SectionHomework,
} from "./section-detail-controller-types";

export function createSectionDetailUiActions(input: {
  getSection: () => SectionDetailPageData["section"];
  getSelectedHomework: () => SectionHomework | null;
  setEditHomeworkMessage: (value: string) => void;
  setEditHomeworkPublishedAt: (value: string) => void;
  setEditHomeworkSubmissionDueAt: (value: string) => void;
  setEditHomeworkSubmissionStartAt: (value: string) => void;
  setEditingHomework: (value: boolean) => void;
  setShowSubscribeDialog: (value: boolean) => void;
  onSuccess?: (action: "subscribe" | "unsubscribe") => void;
  setSubscriptionPendingAction: (
    value: "subscribe" | "unsubscribe" | null,
  ) => void;
}) {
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
    closeSubscribeDialog: () => input.setShowSubscribeDialog(false),
    openSubscribeDialog: () => input.setShowSubscribeDialog(true),
    semesterDate,
    startEditHomework,
    subscriptionAction,
  };
}
