<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { FieldError } from "#lib/components/ui/field/index.js";
import SubscriptionKindOptions from "@/features/subscriptions/components/SubscriptionKindOptions.svelte";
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

let kind = $derived<string | null>(section.kind);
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
      <SubscriptionKindOptions {copy} bind:value={kind} disabled={saving} />
      {#if failed}<FieldError>{copy.failed}</FieldError>{/if}
      <Dialog.Actions cancelLabel={copy.cancel} onCancel={onClose} cancelDisabled={saving}>
        <Button type="submit" disabled={saving} aria-live="polite">
          {saving ? copy.saving : copy.save}
        </Button>
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
