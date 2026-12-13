import { onDestroy } from "svelte";
import type { SubmitFunction } from "$app/forms";

type Submission = {
  validationError: string;
  successPath: string;
  timeoutMs: number;
  failed: string;
  unconfirmed: string;
  onSaved: () => void;
};

export function editorSubmission(read: (data: FormData) => Submission) {
  const feedback = $state({ saving: false, error: "" });
  let cancelSave: (() => void) | undefined;
  onDestroy(() => cancelSave?.());

  const submit: SubmitFunction = ({ cancel, controller, formData }) => {
    if (feedback.saving) return cancel();
    const request = read(formData);
    feedback.error = request.validationError;
    if (feedback.error) return cancel();

    feedback.saving = true;
    const timer = setTimeout(() => {
      controller.abort();
      feedback.saving = false;
      feedback.error = request.unconfirmed;
    }, request.timeoutMs);
    cancelSave = () => {
      clearTimeout(timer);
      controller.abort();
    };

    return async ({ result, update }) => {
      clearTimeout(timer);
      if (controller.signal.aborted) return;
      cancelSave = undefined;
      feedback.saving = false;
      if (result.type === "failure") {
        const message = result.data?.error;
        feedback.error =
          typeof message === "string" && message.trim()
            ? message
            : request.failed;
        return;
      }
      // A lost response or a sign-in redirect cannot confirm the write.
      if (
        result.type !== "redirect" ||
        result.status !== 303 ||
        result.location !== request.successPath
      ) {
        feedback.error = request.unconfirmed;
        return;
      }
      request.onSaved();
      await update({ navigate: false });
    };
  };

  return { feedback, submit };
}
