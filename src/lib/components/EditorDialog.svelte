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
      "@container/editor flex max-h-[min(calc(100dvh-16px),48rem)] min-h-0 min-w-0 w-[calc(100%-32px)] max-w-full flex-col gap-0 overflow-clip p-0 max-[400px]:w-[calc(100%-16px)]",
      "[&>button]:top-[min(1.5rem,28px)] [&>button]:z-20 [&>button]:right-1 [&>button]:-translate-y-1/2 [&>button]:min-h-[44px] [&>button]:min-w-[44px]",
      size === "sm" ? "sm:max-w-lg" : "sm:max-w-2xl",
    )}
  >
    <form
      class="editor grid min-h-0 min-w-0 grid-cols-1 grid-rows-[auto_minmax(min(4rem,20dvh),1fr)_auto_auto] overflow-y-auto"
      method={submission ? "POST" : undefined}
      action={submission?.action}
      {@attach enhanceSubmission}
      {onsubmit}
      aria-busy={saving}
    >
      <Dialog.Header class="sticky top-0 z-10 min-h-[48px] justify-center border-b bg-popover py-[6px] pl-4 sm:pl-6">
        <Dialog.Title class="wrap-anywhere leading-tight">{title}</Dialog.Title>
      </Dialog.Header>
      <ScrollArea class="min-h-0 min-w-0 overflow-clip [&_[data-slot=scroll-area-viewport]]:scroll-py-6">
        <Field.Group
          class={cn(
            "min-w-0 gap-4 p-4 sm:px-6 @max-[18rem]/editor:px-3",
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
          class="rounded-none border-0 border-t bg-destructive/5 px-4 py-[8px] leading-snug wrap-anywhere sm:px-6 @max-[18rem]/editor:px-3 [@media(max-height:30rem)]:py-[5px]"
        >{error}</Alert.Message>
      {/if}
      <Dialog.Actions
        class={cn(
          "mx-0 mb-0 min-w-0 flex-row flex-wrap gap-[8px] py-[12px] sm:px-6 [@media(max-height:30rem)]:py-[5px]",
          "*:max-w-full *:whitespace-normal *:wrap-anywhere @max-[18rem]/editor:px-3",
          "@max-[21rem]/editor:*:grow @max-[21rem]/editor:*:px-2",
        )}
        cancelLabel={copy.cancel}
        onCancel={onClose}
        cancelDisabled={saving}
      >
        <Button class="max-sm:grow" loading={saving} aria-label={saving ? copy.saving : undefined} disabled={saving || submitDisabled} type="submit">
          {saving ? copy.saving : submitLabel}
        </Button>
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* Leave space for the close button even when the title wraps. */
  .editor :global([data-slot="dialog-header"]) {
    padding-right: max(56px, 2.3rem);
  }

  @media (width < 48rem), (any-pointer: coarse) {
    .editor :global([data-slot="dialog-footer"] > button) {
      min-height: 44px;
      padding-block: 6px;
    }
  }
</style>
