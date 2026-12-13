<script lang="ts">
import type { Passkey } from "@better-auth/passkey";
import { passkeyAuthClient } from "#lib/auth/passkey-client.js";
import {
  type ConfirmationResult,
  rejected,
  reloadPage,
  runConfirmation,
} from "#lib/browser/confirmation.js";
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import type { AppLocale } from "@/i18n/config";
import { campusTimestampFormatter } from "@/lib/time/shanghai-format";
import { formatMessage } from "@/shared/lib/format-message";
import { invalidateAll } from "$app/navigation";
import type { SettingsCopy } from "./settings-component-types";

let {
  copy,
  locale,
  passkey,
  errorMessage,
  onSuccess,
}: {
  copy: SettingsCopy;
  locale: AppLocale;
  passkey: Passkey;
  errorMessage: (cause: unknown) => string;
  onSuccess: (message: string) => void;
} = $props();

let deleteOpen = $state(false);
let renaming = $state(false);
let renameResult = $state<ConfirmationResult>("confirmed");
const disabled = $derived(renaming || renameResult === "unconfirmed");
const displayName = $derived(
  passkey.name?.trim() || copy.settings.passkeys.unnamed,
);
let name = $derived(displayName);
const hasNameChange = $derived(
  name.trim().length > 0 && name.trim() !== displayName,
);
const createdAt = $derived(new Date(passkey.createdAt));
const createdAtLabel = $derived(
  campusTimestampFormatter(locale).format(createdAt),
);

async function rename() {
  if (disabled || deleteOpen || !hasNameChange) return;
  const next = name.trim();
  renaming = true;
  renameResult = await runConfirmation(async (signal) => {
    const result = await passkeyAuthClient.passkey.updatePasskey({
      id: passkey.id,
      name: next,
      fetchOptions: { signal },
    });
    if (result.error)
      return rejected(result.error.status, errorMessage(result.error));
    return result.data?.passkey?.id === passkey.id &&
      result.data.passkey.name === next
      ? "confirmed"
      : "unconfirmed";
  });
  renaming = false;
  if (renameResult === "confirmed") onSuccess(copy.settings.passkeys.renamed);
}

async function remove(signal: AbortSignal): Promise<ConfirmationResult> {
  const result = await passkeyAuthClient.passkey.deletePasskey({
    id: passkey.id,
    fetchOptions: { signal },
  });
  if (result.error)
    return rejected(result.error.status, errorMessage(result.error));
  if (!result.data?.status) return "unconfirmed";
  onSuccess(copy.settings.passkeys.deleted);
  await invalidateAll();
  return "confirmed";
}
</script>

<Item.Root class="px-0">
  <form
    aria-label={displayName}
    class="flex min-w-0 w-full flex-wrap items-start gap-2"
    onsubmit={(event) => {
      event.preventDefault();
      void rename();
    }}
  >
    <Item.Content class="min-w-0 basis-48 max-sm:basis-full">
      <label class="sr-only" for={`passkey-name-${passkey.id}`}>
        {formatMessage(copy.settings.passkeys.renameLabel, { name: displayName })}
      </label>
      <Input
        autocomplete="off"
        {disabled}
        id={`passkey-name-${passkey.id}`}
        maxlength={64}
        bind:value={name}
      />
      <Item.Description>
        {copy.settings.passkeys.createdAt}:
        <time datetime={createdAt.toISOString()}>{createdAtLabel}</time>
      </Item.Description>
    </Item.Content>
    <Item.Actions class="ml-auto max-sm:w-full max-sm:*:flex-1">
      <Button
        disabled={!hasNameChange || disabled}
        type="submit"
        variant="secondary"
      >
        {#if renaming}
          <Spinner data-icon="inline-start" />
          {copy.settings.passkeys.saving}
        {:else}
          {copy.settings.passkeys.save}
        {/if}
      </Button>
      <Button
        {disabled}
        onclick={() => { deleteOpen = true; }}
        type="button"
        variant="outline"
      >
        {copy.settings.passkeys.delete}
      </Button>
    </Item.Actions>
    {#if renameResult !== "confirmed"}
      <Item.Footer>
        <Alert.Message variant="destructive">
          {#if renameResult === "unconfirmed"}
            {copy.confirmation.unconfirmed}
            <Button variant="outline" type="button" onclick={reloadPage}>{copy.confirmation.reload}</Button>
          {:else}
            {renameResult.error}
          {/if}
        </Alert.Message>
      </Item.Footer>
    {/if}
  </form>
</Item.Root>

{#if deleteOpen}
  <ConfirmationDialog
    labels={copy.confirmation}
    title={copy.settings.passkeys.deleteConfirmTitle}
    description={formatMessage(copy.settings.passkeys.deleteConfirmDescription, { name: displayName })}
    cancelLabel={copy.settings.passkeys.cancel}
    confirmLabel={copy.settings.passkeys.delete}
    pendingLabel={copy.settings.passkeys.deleting}
    action={remove}
    close={() => { deleteOpen = false; }}
  />
{/if}
