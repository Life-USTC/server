<script lang="ts">
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { redirectWithExternalFallback } from "#lib/navigation/redirect.js";
import type { AppLocale } from "@/i18n/config";
import { formatMessage } from "@/shared/lib/format-message";
import { enhance, type SubmitFunction } from "$app/forms";
import SettingsPasskeysCard from "./SettingsPasskeysCard.svelte";
import SettingsUstcIdentityPanel from "./SettingsUstcIdentityPanel.svelte";
import type { SettingsAccount, SettingsCopy } from "./settings-component-types";

export let accounts: SettingsAccount[];
export let copy: SettingsCopy;
export let locale: AppLocale;
export let isMounted: boolean;
let connecting: string | null = null;
let unlinkAccountId: string | null = null;

function linkAccount(providerId: string): SubmitFunction {
  return ({ cancel }) => {
    if (connecting) return cancel();
    connecting = providerId;
    return async ({ result, update }) => {
      try {
        if (result.type === "redirect") {
          await redirectWithExternalFallback(result.location);
        } else {
          await update({ navigate: false, reset: false });
        }
      } finally {
        connecting = null;
      }
    };
  };
}

$: unlinkAccount = accounts.find(
  (account) => account.id === unlinkAccountId && account.linked,
);
</script>

<section
  aria-label={copy.profile.linkedAccounts}
  class="grid gap-4"
>
  <Item.Group role="list">
    {#each accounts as account (account.id)}
      <Item.Root role="listitem" variant="outline">
        <Item.Content class="min-w-0">
          <Item.Title>{account.name}</Item.Title>
          <Item.Description class="truncate">
            {account.linked ? account.providerAccountId : copy.profile.notConnected}
          </Item.Description>
        </Item.Content>
        <Item.Actions class="flex-wrap justify-end">
          {#if account.linked}
            <Badge variant="secondary">{copy.profile.connected}</Badge>
            <Button
              variant="outline"
              disabled={!isMounted || !account.canUnlink || Boolean(connecting)}
              onclick={() => {
                unlinkAccountId = account.id;
              }}
            >
              {copy.profile.disconnect}
            </Button>
          {:else}
            <form
              method="POST"
              action="?/linkAccount"
              use:enhance={linkAccount(account.id)}
            >
              <input type="hidden" name="providerId" value={account.id} />
              <Button
                type="submit"
                disabled={!isMounted || Boolean(connecting)}
              >
                {connecting === account.id
                  ? copy.profile.pleaseWait
                  : copy.profile.connect}
              </Button>
            </form>
          {/if}
        </Item.Actions>
        {#if account.linked && !account.canUnlink}
          <Item.Footer>
            {copy.profile.cannotDisconnectLast}
          </Item.Footer>
        {/if}
      </Item.Root>

      <SettingsUstcIdentityPanel {account} {copy} {locale} />
    {/each}
  </Item.Group>
</section>

<SettingsPasskeysCard {copy} {locale} />

{#if unlinkAccount}
  <ConfirmationDialog
    labels={copy.confirmation}
    title={copy.profile.disconnectConfirmTitle}
    description={formatMessage(copy.profile.disconnectConfirmDescription, { provider: unlinkAccount.name })}
    cancelLabel={copy.profile.cancel}
    confirmLabel={copy.profile.disconnect}
    pendingLabel={copy.profile.disconnecting}
    secondaryCancel
    action="?/unlinkAccount"
    close={() => { unlinkAccountId = null; }}
  >
    <input type="hidden" name="provider" value={unlinkAccount.id} />
  </ConfirmationDialog>
{/if}
