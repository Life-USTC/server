import { toast } from "@ui-sdk/svelte/toast";
import { onMount } from "svelte";
import { writeClipboardText } from "./clipboard.js";

export function createCopyFeedback() {
  let ready = $state(false);
  let failedKey = $state<string>();
  let confirmation: string | undefined;
  let attempt = 0;

  function reset() {
    // A write can finish after a newer copy or after its dialog closes.
    attempt += 1;
    if (confirmation !== undefined) toast.dismiss(confirmation);
    confirmation = undefined;
    failedKey = undefined;
  }

  onMount(() => {
    ready = true;
    return reset;
  });

  async function copy(
    key: string,
    value: string,
    message: string,
    description?: string,
  ) {
    reset();
    const current = attempt;
    try {
      await writeClipboardText(value);
    } catch {
      if (current === attempt) failedKey = key;
      return;
    }
    if (current !== attempt) return;
    confirmation = toast.success(message, { description, duration: 1800 });
  }

  return {
    copy,
    reset,
    get ready() {
      return ready;
    },
    get failedKey() {
      return failedKey;
    },
  };
}
