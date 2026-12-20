<script lang="ts">
import Link2 from "@lucide/svelte/icons/link-2";
import * as Alert from "#lib/components/ui/alert/index.js";
import {
  Button,
  type ButtonSize,
  type ButtonVariant,
} from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import CalendarSubscriptionDialog from "@/features/calendar/components/CalendarSubscriptionDialog.svelte";
import type { WorkspaceSubscriptionsCopy } from "@/features/workspace/lib/workspace-controller-types";
import type { CalendarLinkLabels } from "@/features/workspace/server/workspace-page-copy";
import { buildReauthenticationPageUrl } from "@/lib/auth/auth-routing";
import { refreshAll } from "$app/navigation";
import { page } from "$app/state";

let {
  calendarLinkState,
  recoveryCopy,
  buttonLabel,
  compactLabel,
  className = "",
  renderTrigger = true,
  sectionCopy,
  showIcon = false,
  showSubscriptionsLink = true,
  size = "default",
  subscriptionCalendarUrl,
  variant = "outline",
}: {
  calendarLinkState?: "ready" | "reauthenticate" | "unavailable";
  recoveryCopy: WorkspaceSubscriptionsCopy["calendarRecovery"];
  buttonLabel: string;
  compactLabel?: string;
  className?: string;
  /** Call open() from the parent control when the trigger is hidden. */
  renderTrigger?: boolean;
  sectionCopy: CalendarLinkLabels;
  showIcon?: boolean;
  showSubscriptionsLink?: boolean;
  size?: ButtonSize;
  subscriptionCalendarUrl: string;
  variant?: ButtonVariant;
} = $props();

const absoluteSubscriptionUrl = $derived.by(() => {
  if (!subscriptionCalendarUrl) return "";
  if (
    subscriptionCalendarUrl.startsWith("http://") ||
    subscriptionCalendarUrl.startsWith("https://")
  ) {
    return subscriptionCalendarUrl;
  }
  if (typeof window === "undefined") return subscriptionCalendarUrl;
  return `${window.location.origin}${subscriptionCalendarUrl}`;
});

const returnTo = $derived(page.url.pathname + page.url.search);
let retrying = $state(false);
let retryFailed = $state(false);

async function retryLink() {
  if (retrying) return;
  retrying = true;
  retryFailed = false;
  try {
    await refreshAll();
  } catch {
    retryFailed = true;
  } finally {
    retrying = false;
  }
}
let isOpen = $state(false);

export function open() {
  retryFailed = false;
  isOpen = true;
}

function setOpen(next: boolean) {
  isOpen = next;
}

function close() {
  setOpen(false);
}
</script>

{#if renderTrigger}
  <Button class={className} {size} {variant} onclick={open} aria-label={buttonLabel}>
    {#if showIcon}
      <Link2 data-icon="inline-start" />
    {/if}
    {#if compactLabel}
      <span class="sm:hidden">{compactLabel}</span>
      <span class="max-sm:hidden">{buttonLabel}</span>
    {:else}
      {buttonLabel}
    {/if}
  </Button>
{/if}

{#if subscriptionCalendarUrl}
<CalendarSubscriptionDialog
  copy={sectionCopy}
  {isOpen}
  onOpenChange={setOpen}
  {showSubscriptionsLink}
  urls={[{
    description: sectionCopy.subscriptionUrlDescription,
    id: "personal-subscription-url",
    label: sectionCopy.subscriptionUrlLabel,
    missingLabel: sectionCopy.subscriptionMissing,
    value: absoluteSubscriptionUrl,
    warning: sectionCopy.subscriptionPrivacyNote,
  }]}
/>

{:else}
<Dialog.Root open={isOpen} onOpenChange={setOpen}>
  <Dialog.Content>
    <Dialog.Header
      heading={buttonLabel}
      description={calendarLinkState === "reauthenticate" ? recoveryCopy.reauthenticate : recoveryCopy.unavailable}
    />
    {#if retryFailed}
      <Alert.Message variant="destructive">{recoveryCopy.unavailable}</Alert.Message>
    {/if}
    <div data-slot="dialog-footer">
      {#if calendarLinkState === "reauthenticate"}
        <Button href={buildReauthenticationPageUrl(returnTo)}>{recoveryCopy.signIn}</Button>
      {:else}
        <Button disabled={retrying} onclick={retryLink}>
          {#if retrying}<Spinner aria-hidden="true" data-icon="inline-start" />{/if}
          {recoveryCopy.retry}
        </Button>
      {/if}
      <Button variant="outline" onclick={close}>{sectionCopy.close}</Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
{/if}
