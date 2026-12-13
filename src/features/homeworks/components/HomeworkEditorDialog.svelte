<script lang="ts">
import type { Snippet } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import { enhance, type SubmitFunction } from "$app/forms";

let {
  onClose,
  copy,
  title,
  submitLabel,
  children,
  submitAction,
  onsubmit,
  saving,
  error,
}: {
  onClose: () => void;
  copy: { cancel: string; saving: string };
  title: string;
  submitLabel: string;
  children: Snippet;
  submitAction?: SubmitFunction;
  onsubmit?: (event: SubmitEvent) => void;
  saving: boolean;
  error: string;
} = $props();

function enhanceSubmission(form: HTMLFormElement) {
  if (submitAction) return enhance(form, submitAction).destroy;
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
    class="flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] min-h-0 max-w-2xl flex-col gap-0 overflow-clip p-0 max-[360px]:h-[calc(100dvh-1rem)] max-[360px]:max-h-[calc(100dvh-1rem)] max-[360px]:w-[calc(100%-1rem)] sm:h-[min(78vh,48rem)] sm:max-h-[min(78vh,48rem)] sm:max-w-2xl"
  >
    <form
      class="flex min-h-0 flex-1 flex-col overflow-hidden"
      method={submitAction ? "POST" : undefined}
      action={submitAction ? "?/createHomework" : undefined}
      {@attach enhanceSubmission}
      {onsubmit}
      aria-busy={saving}
    >
      <Dialog.Header class="shrink-0 border-b px-4 py-4 pr-14 sm:px-6 sm:pr-14">
        <Dialog.Title class="break-words">{title}</Dialog.Title>
      </Dialog.Header>
      <ScrollArea class="h-0 min-h-0 flex-1">
        <Field.Group class="min-w-0 gap-4 px-4 py-4 sm:px-6 sm:py-5 [&_input[type=datetime-local]::-webkit-calendar-picker-indicator]:hidden">
          {@render children()}
        </Field.Group>
      </ScrollArea>
      {#if error}
        <div class="max-h-[30dvh] shrink-0 overflow-y-auto px-4 py-2 sm:px-6">
          <Alert.Message variant="destructive">{error}</Alert.Message>
        </div>
      {/if}
      <Dialog.Actions
        class="mx-0 mb-0 shrink-0 flex-row flex-wrap py-3 sm:px-6"
        cancelLabel={copy.cancel}
        onCancel={onClose}
        cancelDisabled={saving}
      >
        <Button class="max-sm:flex-1" loading={saving} aria-label={saving ? copy.saving : undefined} disabled={saving} type="submit">
          {saving ? copy.saving : submitLabel}
        </Button>
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
