<script lang="ts">
import PaperclipIcon from "@lucide/svelte/icons/paperclip";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";

export let disabled = false;
export let onFile: (file: File) => void;
export let uploadLabel: string;
export let uploading = false;
export let uploadingLabel: string;

let inputRef: HTMLInputElement | null = null;

function openFilePicker() {
  inputRef?.click();
}
</script>

<Button
  {disabled}
  variant="outline"
  aria-label={uploading ? uploadingLabel : uploadLabel}
  title={uploading ? uploadingLabel : uploadLabel}
  class="mr-auto shrink-0 px-3"
  onclick={openFilePicker}
>
  <PaperclipIcon aria-hidden="true" />
  <span class="hidden @sm:inline">{uploading ? uploadingLabel : uploadLabel}</span>
</Button>
<Input
  bind:ref={inputRef}
  aria-hidden="true"
  class="sr-only h-px w-px p-0"
  tabindex={-1}
  type="file"
  {disabled}
  onchange={(event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file) onFile(file);
    input.value = "";
  }}
/>
