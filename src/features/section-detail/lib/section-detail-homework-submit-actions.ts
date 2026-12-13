import { updateSectionHomework } from "./homeworks";
import type { SectionDetailHomeworkActionInput } from "./section-detail-homework-action-types";
import { sectionHomeworkPayloadFromFormData } from "./section-detail-homework-form";

export function createSectionHomeworkSubmitActions(
  input: SectionDetailHomeworkActionInput,
  loadHomeworks: () => Promise<void>,
) {
  async function updateHomework(event: SubmitEvent) {
    event.preventDefault();
    const selectedHomework = input.getSelectedHomework();
    if (!selectedHomework) return;
    input.setEditHomeworkMessage("");
    const homeworkCopy = input.getHomeworkCopy();
    const { error, payload } = sectionHomeworkPayloadFromFormData({
      formData: new FormData(event.currentTarget as HTMLFormElement),
      homeworkCopy,
      timestamps: {
        publishedAt: input.getEditHomeworkPublishedAt(),
        submissionDueAt: input.getEditHomeworkSubmissionDueAt(),
        submissionStartAt: input.getEditHomeworkSubmissionStartAt(),
      },
    });
    if (error || !payload) {
      input.setEditHomeworkMessage(error);
      return;
    }

    const updateResult = await updateSectionHomework(
      selectedHomework.id,
      payload,
    );
    if (updateResult === "homework-error") {
      input.setEditHomeworkMessage(homeworkCopy.updateFailed);
      return;
    }

    input.cancelEditHomework();
    await loadHomeworks();
    input.onSuccess?.("update");
  }

  return { updateHomework };
}
