<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { reloadPage } from "#lib/browser/confirmation.js";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import NotificationPreferences from "@/features/settings/components/NotificationPreferences.svelte";
import SettingsAccountsTab from "@/features/settings/components/SettingsAccountsTab.svelte";
import SettingsAuthorizationsTab from "@/features/settings/components/SettingsAuthorizationsTab.svelte";
import SettingsDangerTab from "@/features/settings/components/SettingsDangerTab.svelte";
import SettingsPreferencesTab from "@/features/settings/components/SettingsPreferencesTab.svelte";
import SettingsProfileTab from "@/features/settings/components/SettingsProfileTab.svelte";
import SettingsSecurityTab from "@/features/settings/components/SettingsSecurityTab.svelte";
import { resolveSettingsPageHeading } from "@/features/settings/lib/settings-page-heading";
import type { SettingsTab } from "@/features/settings/lib/settings-tabs";
import { afterNavigate, goto } from "$app/navigation";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();

let isMounted = $state(false);
const staleProfile = $derived(
  data.tab === "profile" && form?.kind === "staleProfile",
);
let statusMessage = $derived(form?.message ?? data.message);
let copy = $derived(data.copy);
const successMessages = $derived(
  new Map([
    ["CalendarTokenRotated", copy.settings.security.calendarTokenRotated],
    ["AuthorizationRevoked", copy.settings.authorizations.revokeSuccess],
    ["AccountDisconnected", copy.profile.disconnectSuccess],
    ["Success", copy.profile.updateSuccess],
  ]),
);
afterNavigate(({ shallow, to }) => {
  isMounted = true;
  if (shallow || !to) return;
  const message = successMessages.get(to.url.searchParams.get("message") ?? "");
  if (message === undefined) return;
  toast.success(message);
  const nextUrl = new URL(to.url);
  nextUrl.searchParams.delete("message");
  void goto(nextUrl, { shallow: true, replace: true });
});
let pageHeading = $derived(resolveSettingsPageHeading(copy, data.tab));
</script>

<svelte:head><title>{pageHeading.title} - Life@USTC</title></svelte:head>

{#snippet settingsGroup(tab: SettingsTab)}
  {#if tab === "profile"}
    {#key data.user.id}
      <SettingsProfileTab {copy} {isMounted} user={data.user} />
    {/key}
  {:else if tab === "preferences"}
    <SettingsPreferencesTab copy={copy} locale={data.locale} />
    {#if data.notificationPreferences && data.weatherReminders}
      {#key data.user.id}
        <NotificationPreferences weather={data.weatherReminders} userId={data.user.id} copy={copy.settings.preferences.notifications} channels={data.notificationPreferences.channels} interactive={isMounted} />
      {/key}
    {/if}
  {:else if tab === "accounts"}
    <SettingsAccountsTab
      accounts={data.accounts}
      {copy}
      locale={data.locale}
      {isMounted}
    />
  {:else if tab === "authorizations"}
    <SettingsAuthorizationsTab
      authorizations={data.authorizations}
      {copy}
      {isMounted}
      locale={data.locale}
    />
  {:else if tab === "security"}
    {#key data.user.id}
      <SettingsSecurityTab
        activity={data.securityActivity}
        {copy}
        {isMounted}
        locale={data.locale}
        userId={data.user.id}
      />
    {/key}
  {:else}
    <SettingsDangerTab {copy} {isMounted} />
  {/if}
{/snippet}

<CollectionPage
  description={staleProfile ? undefined : pageHeading.description}
  panel={false}
  title={pageHeading.title}
  width="content"
>
  <div
    class="grid min-w-0 gap-4"
    data-settings-active-panel
  >

    {#if staleProfile}
      <Alert.Message variant="destructive" heading={copy.profile.notSaved}>
        <div class="grid justify-items-start gap-3">
          <span id="profile-reload-reason">{copy.profile.staleDraft}</span>
          <Button
            variant="outline"
            type="button"
            aria-describedby="profile-reload-reason"
            onclick={reloadPage}
            {@attach (button: HTMLElement) => button.focus()}
          >{copy.confirmation.reload}</Button>
        </div>
      </Alert.Message>
    {:else if statusMessage && !successMessages.has(statusMessage)}
      <Alert.Root variant="destructive">
        <Alert.Title role="heading" aria-level={2}>{copy.profile.updateError}</Alert.Title>
        <Alert.Description>{statusMessage}</Alert.Description>
      </Alert.Root>
    {/if}

    {#if !staleProfile}
      <div class="grid min-w-0 gap-4" data-settings-active-group>
        {@render settingsGroup(data.tab)}
      </div>
    {/if}
  </div>
</CollectionPage>
