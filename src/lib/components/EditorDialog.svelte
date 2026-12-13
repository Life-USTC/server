<script lang="ts">
import type { Snippet } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import { cn } from "#lib/utils.js";
import { enhance, type SubmitFunction } from "$app/forms";

let {
  onClose,
  copy,
  title,
  submitLabel,
  submitDisabled = false,
  children,
  submission,
  size = "lg",
  onsubmit,
  saving,
  error,
}: {
  onClose: () => void;
  copy: { cancel: string; saving: string };
  title: string;
  submitLabel: string;
  submitDisabled?: boolean;
  children: Snippet;
  submission?: { action: string; submit: SubmitFunction };
  size?: "sm" | "lg";
  onsubmit?: (event: SubmitEvent) => void;
  saving: boolean;
  error: string;
} = $props();

function enhanceSubmission(form: HTMLFormElement) {
  if (submission) return enhance(form, submission.submit).destroy;
}
</script>

<Dialog.Root
  open
  dismissible={!saving}
  onOpenChange={(open) => {
    if (!open && !saving) onClose();
  }}
>
  <Dialog.Content
    closeLabel={copy.cancel + " · " + title}
    showCloseButton={!saving}
    class={cn(
      "flex max-h-[min(calc(100dvh-1rem),48rem)] min-h-0 min-w-0 max-w-full flex-col gap-0 overflow-clip p-0 max-[360px]:w-[calc(100%-1rem)]",
      "[&>button]:top-6 [&>button]:-translate-y-1/2",
      size === "sm" ? "sm:max-w-lg" : "sm:max-w-2xl",
    )}
  >
    <form
      class="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto_auto] overflow-clip"
      method={submission ? "POST" : undefined}
      action={submission?.action}
      {@attach enhanceSubmission}
      {onsubmit}
      aria-busy={saving}
    >
      <Dialog.Header class="min-h-12 justify-center border-b px-4 py-3 sm:px-6">
        <Dialog.Title class="pr-4 wrap-anywhere">{title}</Dialog.Title>
      </Dialog.Header>
      <ScrollArea class="min-h-0 min-w-0 [&_[data-slot=scroll-area-viewport]]:scroll-py-6">
        <Field.Group
          class={cn(
            "min-w-0 gap-4 p-4 sm:px-6",
            "[@media(max-height:30rem)]:gap-2 [@media(max-height:30rem)]:py-2 [@media(max-height:30rem)]:[&_[data-slot=field]]:gap-1",
            "[&_input[type=datetime-local]::-webkit-calendar-picker-indicator]:hidden",
          )}
        >
          {@render children()}
        </Field.Group>
      </ScrollArea>
      {#if error}
        <Alert.Message
          variant="destructive"
          class="max-h-[30dvh] overflow-y-auto rounded-none border-0 border-t bg-destructive/5 px-4 wrap-anywhere sm:px-6"
        >{error}</Alert.Message>
      {/if}
      <Dialog.Actions
        class="mx-0 mb-0 flex-row flex-wrap py-3 sm:px-6 [@media(max-height:30rem)]:py-2"
        cancelLabel={copy.cancel}
        onCancel={onClose}
        cancelDisabled={saving}
      >
        <Button class="max-sm:flex-1" loading={saving} aria-label={saving ? copy.saving : undefined} disabled={saving || submitDisabled} type="submit">
          {saving ? copy.saving : submitLabel}
        </Button>
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
