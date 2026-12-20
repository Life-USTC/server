<script lang="ts">
import { ChevronDownIcon } from "@lucide/svelte";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import { toast } from "@ui-sdk/svelte/toast";
import { fromStore } from "svelte/store";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { getSavedControls } from "@/features/saved-items/lib/saved-controls";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { getShellViewer } from "@/lib/shell/shell-viewer";

let {
  id,
  copy,
}: { id: string; copy: AppPageCopy["youngEvents"]["workspace"] } = $props();

const prefix = $props.id();
const viewer = getShellViewer();
const control = getSavedControls();
const favorite = $derived(
  control($viewer.status === "ready" ? $viewer.viewer?.id : undefined, {
    type: "event",
    id,
  }),
);
const state = $derived(fromStore(favorite));
const settings = $derived(state.current.reminders);
const busy = $derived(state.current.status !== "ready");
let remindSignup = $derived(settings?.remindSignup ?? true);
let remindDeadline = $derived(settings?.remindDeadline ?? true);
let remindStart = $derived(settings?.remindStart ?? true);
const dirty = $derived(
  settings &&
    (remindSignup !== settings.remindSignup ||
      remindDeadline !== settings.remindDeadline ||
      remindStart !== settings.remindStart),
);
const summary = $derived(
  [
    settings?.remindSignup && copy.signupShort,
    settings?.remindDeadline && copy.deadlineShort,
    settings?.remindStart && copy.startShort,
  ]
    .filter(Boolean)
    .join(" · ") || copy.noReminders,
);
async function save() {
  if (!dirty || busy) return;
  const current = favorite;
  const ok = await current.updateReminders({
    remindSignup,
    remindDeadline,
    remindStart,
  });
  if (current !== favorite) return;
  if (ok) toast.success(copy.saved);
  else toast.error(copy.failed);
}
</script>

{#if settings}
  <div class="grid min-w-0 grid-cols-1 gap-1 [overflow-wrap:anywhere] [&_button]:max-w-full [&_button]:whitespace-normal">
    <p class="text-muted-foreground text-sm">{copy.reminderSummary.replace("{value}",summary)}</p>
      <Collapsible class="group/reminders">
        <CollapsibleTrigger>
          {#snippet render({ props })}
            <Button {...props} class="h-auto min-h-9" variant="ghost" size="sm">
              {copy.reminderSettings}
            <ChevronDownIcon data-icon="inline-end" class="transition-transform group-data-open/reminders:rotate-180" />
            </Button>
          {/snippet}
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div class="grid min-w-0 grid-cols-1 gap-3 pt-3">
            <Field.FieldSet disabled={busy}>
              <Field.FieldLegend class="sr-only">{copy.reminderSettings}</Field.FieldLegend>
              <Field.FieldGroup>
              <Field.Field orientation="horizontal"><Checkbox id={`${prefix}-signup`} bind:checked={remindSignup} /><Field.FieldLabel for={`${prefix}-signup`}>{copy.signupReminder}</Field.FieldLabel></Field.Field>
              <Field.Field orientation="horizontal"><Checkbox id={`${prefix}-deadline`} bind:checked={remindDeadline} /><Field.FieldLabel for={`${prefix}-deadline`}>{copy.deadlineReminder}</Field.FieldLabel></Field.Field>
              <Field.Field orientation="horizontal"><Checkbox id={`${prefix}-start`} bind:checked={remindStart} /><Field.FieldLabel for={`${prefix}-start`}>{copy.startReminder}</Field.FieldLabel></Field.Field>
              </Field.FieldGroup>
            </Field.FieldSet>
          <Button class="h-auto min-h-9 justify-self-start" disabled={busy || !dirty} variant="outline" onclick={save}>{copy.save}</Button>
          </div>
        </CollapsiblePanel>
      </Collapsible>
  </div>
{/if}
