<script lang="ts">
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import type { SettingsCopy } from "./settings-component-types";

export let copy: SettingsCopy;
export let isMounted: boolean;

let open = false;
let confirmValue = "";
</script>

<section
  aria-labelledby="settings-danger-title"
  class="grid gap-4"
  data-settings-danger-region
>
  <div class="grid gap-1">
    <h2 class="text-destructive section-heading" id="settings-danger-title">
      {copy.profile.deleteAccountTitle}
    </h2>
    <p class="text-muted-foreground text-sm">
      {copy.profile.deleteAccountDescription}
    </p>
  </div>

  <Button variant="destructive" class="w-fit" disabled={!isMounted} onclick={() => { open = true; }}>
    {copy.profile.deleteAccount}
  </Button>
</section>

{#if open}
  <ConfirmationDialog
    labels={copy.confirmation}
    title={copy.profile.deleteAccountConfirmTitle}
    description={copy.profile.deleteAccountConfirmDescription}
    cancelLabel={copy.profile.cancel}
    confirmLabel={copy.profile.deleteAccount}
    pendingLabel={copy.confirmation.deleting}
    confirmDisabled={confirmValue !== "DELETE"}
    secondaryCancel
    action="?/deleteAccount"
    close={() => { open = false; confirmValue = ""; }}
  >
    {#snippet children(disabled)}
      <Field.Field>
        <Field.Label for="delete-confirm">
          {copy.profile.deleteAccountConfirmPrompt.replace("{phrase}", "DELETE")}
        </Field.Label>
        <Input
          id="delete-confirm"
          name="confirm"
          placeholder="DELETE"
          pattern="DELETE"
          required
          {disabled}
          bind:value={confirmValue}
        />
      </Field.Field>
    {/snippet}
  </ConfirmationDialog>
{/if}
