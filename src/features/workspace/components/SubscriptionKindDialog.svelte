<script lang="ts">
import { Radio, RadioGroup } from "@ui-sdk/svelte/radio";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { FieldError } from "#lib/components/ui/field/index.js";
import { subscriptionKindSchema } from "@/features/subscriptions/lib/subscription-kind";
import { saveSubscriptionKind } from "@/features/subscriptions/lib/subscription-kind-client";
import type {
  WorkspaceSubscribedSection,
  WorkspaceSubscriptionsCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { invalidateAll } from "$app/navigation";

let {
  section,
  copy,
  onClose,
}: {
  section: WorkspaceSubscribedSection;
  copy: WorkspaceSubscriptionsCopy["kindEditor"];
  onClose: () => void;
} = $props();

let kind = $derived<string>(section.kind);
let saving = $state(false);
let failed = $state(false);

async function save(event: SubmitEvent) {
  event.preventDefault();
  const parsed = subscriptionKindSchema.safeParse(kind);
  if (saving || !parsed.success) return;
  saving = true;
  failed = false;
  try {
    if (await saveSubscriptionKind(section.jwId, parsed.data)) {
      await invalidateAll();
      onClose();
    } else {
      failed = true;
    }
  } catch {
    failed = true;
  } finally {
    saving = false;
  }
}
</script>

<Dialog.Root
  open
  dismissible={!saving}
  onOpenChange={(open) => {
    if (!open && !saving) onClose();
  }}
>
  <Dialog.Content class="dialog-reflow max-w-full" showCloseButton={!saving}>
    <Dialog.Header heading={copy.title}>
      <Dialog.Description class="grid gap-0.5 [overflow-wrap:anywhere]">
        {#if section.course.namePrimary}<span>{section.course.namePrimary}</span>{/if}
        <span class="font-mono text-xs">{section.code}</span>
      </Dialog.Description>
    </Dialog.Header>
    <form onsubmit={save} aria-busy={saving} class="grid min-w-0 grid-cols-1 gap-4">
      <RadioGroup
        required
        aria-label={copy.title}
        bind:value={kind}
        disabled={saving}
        class="grid min-w-0 grid-cols-1 gap-1 rounded-xl bg-muted p-1 @min-[16rem]/dialog:grid-cols-3"
      >
        {#each subscriptionKindSchema.options as option (option)}
          <Radio
            value={option}
            class="min-h-11 min-w-0 rounded-lg px-1 text-sm font-medium text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-checked:bg-background data-checked:font-semibold data-checked:text-foreground data-checked:shadow-sm data-checked:ring-1 data-checked:ring-border dark:data-checked:bg-accent"
          >
            {copy[option]}
          </Radio>
        {/each}
      </RadioGroup>
      {#if failed}<FieldError>{copy.failed}</FieldError>{/if}
      <Dialog.Actions cancelLabel={copy.cancel} onCancel={onClose} cancelDisabled={saving}>
        <Button type="submit" disabled={saving} aria-live="polite">
          {saving ? copy.saving : copy.save}
        </Button>
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
