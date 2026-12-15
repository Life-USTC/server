<script lang="ts">
import BookmarkPlusIcon from "@lucide/svelte/icons/bookmark-plus";
import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";
import SignInButton from "#lib/components/SignInButton.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import type { SectionDetailCopy } from "@/features/section-detail/lib/section-detail-controller-types";
import SectionCancelSubscription from "@/features/subscriptions/components/SectionCancelSubscription.svelte";
import SubscriptionKindOptions from "@/features/subscriptions/components/SubscriptionKindOptions.svelte";
import {
  type SubscriptionKind,
  subscriptionKindSchema,
} from "@/features/subscriptions/lib/subscription-kind";
import { saveSubscriptionKind } from "@/features/subscriptions/lib/subscription-kind-client";
import { enhance, type SubmitFunction } from "$app/forms";

let {
  courseName,
  isSubscribed,
  subscriptionKind,
  jwId,
  openCalendar,
  close,
  commonCopy,
  homeworkCopy,
  sectionCopy,
  signedIn,
  onSuccess,
}: {
  courseName: string;
  isSubscribed: boolean;
  subscriptionKind?: SubscriptionKind;
  jwId: number;
  openCalendar: () => void;
  close: () => void;
  commonCopy: SectionDetailCopy["common"];
  homeworkCopy: SectionDetailCopy["homeworks"];
  sectionCopy: SectionDetailCopy["sectionDetail"];
  signedIn: boolean;
  onSuccess: (action: "subscribe" | "unsubscribe" | "role") => void;
} = $props();

let pending = $state(false);
let subscribeError = $state("");
let roleError = $state(false);
let kind = $derived<string | null>(subscriptionKind ?? null);
const roleCopy = $derived(sectionCopy.subscriptions.kindEditor);

async function saveRole(event: SubmitEvent) {
  event.preventDefault();
  const parsed = subscriptionKindSchema.safeParse(kind);
  if (
    pending ||
    !subscriptionKind ||
    !parsed.success ||
    parsed.data === subscriptionKind
  )
    return;
  pending = true;
  roleError = false;
  try {
    if (await saveSubscriptionKind(jwId, parsed.data)) onSuccess("role");
    else roleError = true;
  } catch {
    roleError = true;
  } finally {
    pending = false;
  }
}
const submit: SubmitFunction = ({ cancel }) => {
  if (pending) {
    cancel();
    return;
  }
  const action = isSubscribed ? "unsubscribe" : "subscribe";
  pending = true;
  subscribeError = "";
  return async ({ result, update }) => {
    try {
      // Applying a network error would replace the open dialog with an error page.
      if (result.type === "error" || result.type === "failure") {
        if (action === "subscribe") {
          subscribeError =
            result.type === "failure" && typeof result.data?.error === "string"
              ? result.data.error
              : sectionCopy.subscribeFailed;
        }
        return;
      }
      await update({ navigate: false, reset: false });
      onSuccess(action);
    } finally {
      pending = false;
    }
  };
};
</script>

<Dialog.Root
  open
  dismissible={!pending}
  onOpenChange={(open) => {
    if (!open) close();
  }}
>
  <Dialog.Content
    class="dialog-reflow max-w-full sm:max-w-sm"
    aria-labelledby="section-subscribe-title"
    showCloseButton={!pending}
  >
    <Dialog.Header
      titleId="section-subscribe-title"
      heading={isSubscribed ? sectionCopy.subscribeSuccess : sectionCopy.subscribeLabel}
      description={courseName}
    />
    <Button
      icon={CalendarPlusIcon}
      class="sm:w-fit @max-[12rem]/dialog:[&_svg]:hidden"
      variant="outline"
      disabled={pending}
      onclick={openCalendar}
    >
      {sectionCopy.addToCalendar}
    </Button>
    {#if subscriptionKind}
      <form onsubmit={saveRole} aria-busy={pending} class="grid min-w-0 gap-3">
        <h3 class="text-sm font-semibold">{roleCopy.title}</h3>
        <SubscriptionKindOptions copy={roleCopy} bind:value={kind} disabled={pending} />
        {#if roleError}
          <Alert.Message variant="destructive">{roleCopy.failed}</Alert.Message>
        {/if}
        <Button type="submit" class="justify-self-start" disabled={pending || kind === subscriptionKind}>
          {roleCopy.save}
        </Button>
      </form>
    {/if}
    {#if subscribeError}
      <Alert.Message variant="destructive">{subscribeError}</Alert.Message>
    {/if}
    <div data-slot="dialog-footer">
      <Button variant="secondary" disabled={pending} onclick={close}>{homeworkCopy.cancel}</Button>
      {#if isSubscribed}
        <SectionCancelSubscription
          copy={sectionCopy.subscriptions}
          name={courseName}
          label={sectionCopy.unsubscribeLabel}
          {pending}
          action={submit}
        />
      {:else if signedIn}
        <form method="POST" action="?/subscribe" class="grid min-w-0" use:enhance={submit}>
          <Button icon={BookmarkPlusIcon} type="submit" disabled={pending}>
            {pending ? sectionCopy.subscribing : sectionCopy.subscribeLabel}
          </Button>
        </form>
      {:else}
        <SignInButton>{commonCopy.signIn ?? ""}</SignInButton>
      {/if}
    </div>
  </Dialog.Content>
</Dialog.Root>
