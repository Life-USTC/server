<script lang="ts">
import Fingerprint from "@lucide/svelte/icons/fingerprint";
import { toast } from "@ui-sdk/svelte/toast";
import { onMount } from "svelte";
import {
  isPasskeySupported,
  passkeyAuthClient,
  passkeyClientErrorKind,
} from "#lib/auth/passkey-client.js";
import {
  CONFIRMATION_TIMEOUT_MS,
  reloadPage,
} from "#lib/browser/confirmation.js";
import EmptyState from "#lib/components/EmptyState.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as InputGroup from "#lib/components/ui/input-group/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import type { AppLocale } from "@/i18n/config";
import { invalidateAll } from "$app/navigation";
import SettingsPasskeyRow from "./SettingsPasskeyRow.svelte";
import type { SettingsCopy } from "./settings-component-types";

export let copy: SettingsCopy;
export let locale: AppLocale;

const getPasskeysStore = passkeyAuthClient.useListPasskeys;
const passkeyQuery = getPasskeysStore();
let adding = false;
let name = "";
let error = "";
let supported: boolean | null = null;

let removed: string[] = [];
let refreshFailed = false;
$: passkeys = ($passkeyQuery.data ?? []).filter(
  (key) => !removed.includes(key.id),
);

async function onDeleted(id: string) {
  // Better Auth refetches passkeys and SvelteKit refreshes linked account availability.
  // Neither read should leave a confirmed deletion actionable.
  removed = [...removed, id];
  toast.success(copy.settings.passkeys.deleted);
  const timer = setTimeout(() => {
    refreshFailed = true;
  }, CONFIRMATION_TIMEOUT_MS);
  try {
    await invalidateAll();
    refreshFailed = false;
  } catch {
    refreshFailed = true;
  } finally {
    clearTimeout(timer);
  }
}

onMount(() => {
  supported = isPasskeySupported();
});

function errorMessage(error: unknown, editing = false) {
  const kind = passkeyClientErrorKind(error);
  if (editing && kind === "last-method")
    return copy.profile.cannotDisconnectLast;
  if (kind === "stale-session") return copy.settings.passkeys.staleSession;
  if (kind === "duplicate") return copy.settings.passkeys.duplicate;
  if (kind === "cancelled") return copy.settings.passkeys.cancelled;
  return copy.settings.passkeys.genericError;
}

async function addPasskey() {
  const passkeyName = name.trim();
  if (!passkeyName || adding || supported !== true) return;

  error = "";
  adding = true;
  try {
    const result = await passkeyAuthClient.passkey.addPasskey({
      name: passkeyName,
    });
    if (result.error) {
      error = errorMessage(result.error);
      return;
    }
    name = "";
    error = "";
    toast.success(copy.settings.passkeys.added);
    await $passkeyQuery.refetch();
    await invalidateAll();
  } catch {
    error = copy.settings.passkeys.genericError;
  } finally {
    adding = false;
  }
}
</script>

<section class="grid gap-4" data-passkey-settings>
  <div class="grid gap-1">
    <h2 class="section-heading">{copy.settings.passkeys.title}</h2>
    <p class="text-muted-foreground text-sm">{copy.settings.passkeys.description}</p>
  </div>

  <div class="flex flex-col gap-4">
    {#if supported === false}
      <Alert.Root>
        <Fingerprint />
        <Alert.Title>{copy.settings.passkeys.unsupportedTitle}</Alert.Title>
        <Alert.Description>
          {copy.settings.passkeys.unsupportedDescription}
        </Alert.Description>
      </Alert.Root>
    {/if}

    {#if refreshFailed}
      <Alert.Message variant="destructive">
        {copy.confirmation.refreshFailed}
        <Button variant="outline" type="button" onclick={reloadPage}>{copy.confirmation.reload}</Button>
      </Alert.Message>
    {/if}
    {#if error}
      <Alert.Message variant="destructive">{error}</Alert.Message>
    {/if}

    <form
      onsubmit={(event) => {
        event.preventDefault();
        void addPasskey();
      }}
    >
      <Field.FieldGroup>
        <Field.Field data-disabled={supported !== true}>
          <Field.FieldLabel for="new-passkey-name">
            {copy.settings.passkeys.name}
          </Field.FieldLabel>
          <InputGroup.Root>
            <InputGroup.Input
              autocomplete="off"
              disabled={supported !== true || adding}
              id="new-passkey-name"
              maxlength={64}
              placeholder={copy.settings.passkeys.namePlaceholder}
              bind:value={name}
            />
            <InputGroup.Addon align="inline-end">
              <InputGroup.Button
                disabled={supported !== true || adding || !name.trim()}
                type="submit"
              >
                {#if adding}
                  <Spinner data-icon="inline-start" />
                  {copy.settings.passkeys.adding}
                {:else}
                  {copy.settings.passkeys.add}
                {/if}
              </InputGroup.Button>
            </InputGroup.Addon>
          </InputGroup.Root>
        </Field.Field>
      </Field.FieldGroup>
    </form>

    {#if $passkeyQuery.isPending}
      <div class="flex flex-col gap-2" aria-label={copy.settings.passkeys.title}>
        <Skeleton class="h-12 w-full" />
        <Skeleton class="h-12 w-full" />
      </div>
    {:else if $passkeyQuery.error}
      <Alert.Root variant="destructive">
        <Alert.Title>{copy.settings.passkeys.loadErrorTitle}</Alert.Title>
        <Alert.Description>
          {copy.settings.passkeys.loadErrorDescription}
        </Alert.Description>
        <Alert.Action>
          <Button
            onclick={() => {
              void $passkeyQuery.refetch();
            }}
            variant="outline"
          >
            {copy.settings.passkeys.retry}
          </Button>
        </Alert.Action>
      </Alert.Root>
    {:else if passkeys.length === 0}
      <EmptyState icon={Fingerprint} title={copy.settings.passkeys.emptyTitle} description={copy.settings.passkeys.emptyDescription} />
    {:else}
      <Item.Group rows>
        {#each passkeys as passkey (passkey.id)}
          <SettingsPasskeyRow
            {copy}
            {locale}
            {passkey}
            errorMessage={(cause) => errorMessage(cause, true)}
            {onDeleted}
            onSuccess={(message) => toast.success(message)}
          />
        {/each}
      </Item.Group>
    {/if}
  </div>
</section>
