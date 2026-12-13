import { onMount } from "svelte";
import { writeClipboardText } from "#lib/browser/clipboard.js";

export function createGuideClipboard() {
  let ready = $state(false);
  let copiedKey = $state<string>();
  let manual = $state<{ key: string; value: string }>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;

  function reset() {
    attempt += 1;
    clearTimeout(timer);
    timer = undefined;
    copiedKey = undefined;
    manual = undefined;
  }

  onMount(() => {
    ready = true;
    return reset;
  });

  async function copy(key: string, value: string) {
    reset();
    const current = attempt;
    try {
      await writeClipboardText(value);
      if (current !== attempt) return;
      copiedKey = key;
      timer = setTimeout(reset, 1800);
    } catch {
      if (current === attempt) manual = { key, value };
    }
  }

  return {
    copy,
    reset,
    get ready() {
      return ready;
    },
    get copiedKey() {
      return copiedKey;
    },
    get manual() {
      return manual;
    },
  };
}
