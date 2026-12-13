<script lang="ts">
import type { Passkey } from "@better-auth/passkey";
import { passkeyAuthClient } from "#lib/auth/passkey-client.js";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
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
  reportError,
  onSuccess,
}: {
  copy: SettingsCopy;
  locale: AppLocale;
  passkey: Passkey;
  reportError: (cause?: unknown) => void;
  onSuccess: (message: string) => void;
} = $props();

let deleteOpen = $state(false);
let pending = $state<"rename" | "delete" | null>(null);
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

async function changePasskey(action: "rename" | "delete") {
  if (pending || (action === "rename" && !hasNameChange)) return;

  pending = action;
  try {
    const result =
      action === "rename"
        ? await passkeyAuthClient.passkey.updatePasskey({
            id: passkey.id,
            name: name.trim(),
          })
        : await passkeyAuthClient.passkey.deletePasskey({ id: passkey.id });
    if (result.error) {
      deleteOpen = false;
      reportError(result.error);
      return;
    }
    if (action === "delete") deleteOpen = false;
    onSuccess(
      action === "rename"
        ? copy.settings.passkeys.renamed
        : copy.settings.passkeys.deleted,
    );
    if (action === "delete") await invalidateAll();
  } catch {
    if (action === "delete") deleteOpen = false;
    reportError();
  } finally {
    pending = null;
  }
}
</script>

<Item.Root class="px-0">
  <form
    aria-label={displayName}
    class="flex min-w-0 w-full flex-wrap items-start gap-2"
    onsubmit={(event) => {
      event.preventDefault();
      void changePasskey("rename");
    }}
  >
    <Item.Content class="min-w-0 basis-48 max-sm:basis-full">
      <label class="sr-only" for={`passkey-name-${passkey.id}`}>
        {formatMessage(copy.settings.passkeys.renameLabel, { name: displayName })}
      </label>
      <Input
        autocomplete="off"
        disabled={Boolean(pending)}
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
        disabled={!hasNameChange || Boolean(pending)}
        type="submit"
        variant="secondary"
      >
        {#if pending === "rename"}
          <Spinner data-icon="inline-start" />
          {copy.settings.passkeys.saving}
        {:else}
          {copy.settings.passkeys.save}
        {/if}
      </Button>
      <Button
        disabled={Boolean(pending)}
        onclick={() => { deleteOpen = true; }}
        type="button"
        variant="outline"
      >
        {copy.settings.passkeys.delete}
      </Button>
    </Item.Actions>
  </form>
</Item.Root>

<AlertDialog.Root
  bind:open={deleteOpen}
  onOpenChange={(open) => {
    if (open || pending !== "delete") deleteOpen = open;
  }}
>
  <AlertDialog.Confirmation
    title={copy.settings.passkeys.deleteConfirmTitle}
    description={formatMessage(copy.settings.passkeys.deleteConfirmDescription, { name: displayName })}
    cancelLabel={copy.settings.passkeys.cancel}
    confirmLabel={pending === "delete" ? copy.settings.passkeys.deleting : copy.settings.passkeys.delete}
    pending={pending === "delete"}
    onclick={() => changePasskey("delete")}
  />
</AlertDialog.Root>
