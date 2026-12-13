import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy } from "svelte";
import type { SubmitFunction } from "$app/forms";
import { refreshAll } from "$app/navigation";
import { page } from "$app/state";

type Submission = {
  validationError: string;
  successPath: string;
  timeoutMs: number;
  failed: string;
  unconfirmed: string;
  success: string;
  refreshFailed: string;
  onClose: () => void;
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
    let saved = false;
    function finish(refreshed = false) {
      clearTimeout(timer);
      cancelSave = undefined;
      feedback.saving = false;
      if (!saved) return;
      request.onClose();
      if (refreshed) toast.success(request.success);
      else toast.error(request.refreshFailed);
    }

    const timer = setTimeout(() => {
      controller.abort();
      if (!saved) feedback.error = request.unconfirmed;
      finish();
    }, request.timeoutMs);
    cancelSave = () => {
      clearTimeout(timer);
      controller.abort();
    };

    return async ({ result }) => {
      if (controller.signal.aborted) return;
      if (result.type === "failure") {
        const message = result.data?.error;
        feedback.error =
          typeof message === "string" && message.trim()
            ? message
            : request.failed;
        return finish();
      }

      // A lost response or a sign-in redirect cannot confirm the write.
      if (
        result.type !== "redirect" ||
        result.status !== 303 ||
        result.location !== request.successPath
      ) {
        feedback.error = request.unconfirmed;
        return finish();
      }
      // Restore focus after the list reflects the edit and its current filters.
      saved = true;
      const refreshed =
        navigator.onLine &&
        (await refreshAll().then(
          () => !page.error,
          () => false,
        ));
      if (!controller.signal.aborted) {
        finish(refreshed);
      } else if (
        cancelSave &&
        page.error &&
        page.url.pathname === request.successPath
      ) {
        // A failed refresh can destroy the form before Kit sets page.error.
        toast.error(request.refreshFailed);
      }
    };
  };

  return { feedback, submit };
}
