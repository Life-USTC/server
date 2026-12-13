<script lang="ts">
import LaptopIcon from "@lucide/svelte/icons/laptop";
import { toast } from "@ui-sdk/svelte/toast";
import { onMount } from "svelte";
import {
  buildReauthenticationPageUrl,
  buildSignInPageUrl,
} from "#lib/auth/auth-routing.js";
import { passkeyAuthClient as authClient } from "#lib/auth/passkey-client.js";
import {
  CONFIRMATION_TIMEOUT_MS,
  type ConfirmationResult,
  rejected,
} from "#lib/browser/confirmation.js";
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { summarizeAuditUserAgent } from "@/features/settings/lib/security-device-label";
import type { AppLocale } from "@/i18n/config";
import { createCampusTimestampFormatter } from "@/lib/time/shanghai-format";
import type { SettingsCopy } from "./settings-component-types";

type Session = NonNullable<
  Awaited<ReturnType<typeof authClient.listSessions>>["data"]
>[number];
type RevokeAction =
  | { kind: "single"; session: Session }
  | { kind: "others" | "all" };

export let copy: SettingsCopy;
export let locale: AppLocale;

let sessions: Session[] = [];
let currentSessionID: string | null = null;
let loading = true;
let loaded = false;
let loadError = false;
let needsReauthentication = false;
let pending: RevokeAction | null = null;

$: labels = copy.settings.security.sessions;
$: canRevoke = loaded && !loading && !pending;
$: hasOtherSessions = sessions.some(
  (session) => session.id !== currentSessionID,
);
$: formatDate = createCampusTimestampFormatter(locale);
$: confirmation =
  pending?.kind === "all"
    ? labels.confirmAll
    : pending?.kind === "others"
      ? labels.confirmOthers
      : pending?.kind === "single" && pending.session.id === currentSessionID
        ? labels.confirmCurrent
        : labels.confirmOne;

onMount(() => {
  void loadSessions();
});

async function loadSessions() {
  loading = true;
  loaded = false;
  loadError = false;
  needsReauthentication = false;
  try {
    const options = {
      fetchOptions: { signal: AbortSignal.timeout(CONFIRMATION_TIMEOUT_MS) },
    };
    const [list, current] = await Promise.all([
      authClient.listSessions(options),
      authClient.getSession(options),
    ]);
    if (list.error?.code === "SESSION_NOT_FRESH") {
      needsReauthentication = true;
      return;
    }
    if (list.error || current.error || !current.data) {
      loadError = true;
      return;
    }
    sessions = list.data ?? [];
    currentSessionID = current.data.session.id;
    loaded = true;
  } catch {
    loadError = true;
  } finally {
    loading = false;
  }
}

async function revoke(
  action: RevokeAction,
  signal: AbortSignal,
): Promise<ConfirmationResult> {
  const fetchOptions = { signal };
  const result =
    action.kind === "single"
      ? await authClient.revokeSession({
          token: action.session.token,
          fetchOptions,
        })
      : action.kind === "others"
        ? await authClient.revokeOtherSessions({ fetchOptions })
        : await authClient.revokeSessions({ fetchOptions });
  if (result.error) {
    return rejected(
      result.error.status,
      result.error.code === "SESSION_NOT_FRESH"
        ? labels.reauthenticateDescription
        : labels.revokeError,
    );
  }
  if (result.data?.status !== true) return "unconfirmed";

  if (
    action.kind === "all" ||
    (action.kind === "single" && action.session.id === currentSessionID)
  ) {
    window.location.assign(buildSignInPageUrl("/account/settings/security"));
  } else {
    toast.success(labels.revoked);
    void loadSessions();
  }
  return "confirmed";
}
</script>

<section aria-labelledby="active-sessions-title" class="grid gap-4" data-session-settings>
  <header class="grid gap-1">
    <h2 id="active-sessions-title" class="section-heading">{labels.title}</h2>
    <p class="text-sm text-muted-foreground">{labels.description}</p>
  </header>

  {#if loading}
    <div class="flex flex-col gap-2" aria-label={labels.loading} role="status">
      <Skeleton class="h-20 w-full" />
      <Skeleton class="h-20 w-full" />
    </div>
  {/if}
  {#if loadError}
    <Alert.Root variant="destructive">
      <Alert.Title>{labels.loadError}</Alert.Title>
      <Alert.Description>
        <Button variant="outline" disabled={loading} onclick={loadSessions}>{labels.retry}</Button>
      </Alert.Description>
    </Alert.Root>
  {/if}
  {#if needsReauthentication}
    <Alert.Root>
      <Alert.Title>{labels.reauthenticateDescription}</Alert.Title>
      <Alert.Description>
        <Button href={buildReauthenticationPageUrl("/account/settings/security")} variant="outline">{labels.reauthenticate}</Button>
      </Alert.Description>
    </Alert.Root>
  {/if}
  {#if loaded && sessions.length === 0}
    <EmptyState icon={LaptopIcon} title={labels.empty} />
  {:else if loaded && sessions.length > 0}
    <Item.Group rows role="list">
      {#each sessions as session (session.id)}
        <Item.Root role="listitem" class="flex-col items-stretch sm:flex-row sm:items-center" data-session-id={session.id}>
          <Item.Content>
            <Item.Title class="flex-wrap line-clamp-none">
              {summarizeAuditUserAgent(session.userAgent ?? null) ?? labels.unknownDevice}
              {#if session.id === currentSessionID}<Badge variant="secondary">{labels.current}</Badge>{/if}
            </Item.Title>
            <Item.Description class="line-clamp-none">
              {labels.createdAt.replace("{time}", formatDate(session.createdAt))}
              <br />
              {labels.expiresAt.replace("{time}", formatDate(session.expiresAt))}
            </Item.Description>
          </Item.Content>
          <Item.Actions class="self-end sm:self-auto">
            <Button variant="outline" disabled={!canRevoke} onclick={() => { pending = { kind: "single", session }; }}>
              {labels.revokeOne}
            </Button>
          </Item.Actions>
        </Item.Root>
      {/each}
    </Item.Group>
  {/if}

  <div class="flex flex-col gap-2 sm:flex-row">
    <Button variant="outline" disabled={!canRevoke || !hasOtherSessions} onclick={() => { pending = { kind: "others" }; }}>
      {labels.revokeOthers}
    </Button>
    <Button variant="destructive" disabled={!canRevoke || sessions.length === 0} onclick={() => { pending = { kind: "all" }; }}>
      {labels.revokeAll}
    </Button>
  </div>
</section>

{#if pending}
  {@const selection = pending}
  <ConfirmationDialog
    labels={copy.confirmation}
    title={labels.confirmTitle}
    description={confirmation}
    cancelLabel={copy.profile.cancel}
    confirmLabel={labels.confirm}
    action={(signal) => revoke(selection, signal)}
    close={() => { pending = null; }}
  >
    {#if selection.kind === "single"}
      <p class="wrap-anywhere text-sm text-muted-foreground">
        {summarizeAuditUserAgent(selection.session.userAgent ?? null) ?? labels.unknownDevice}
        · {labels.createdAt.replace("{time}", formatDate(selection.session.createdAt))}
      </p>
    {/if}
  </ConfirmationDialog>
{/if}
