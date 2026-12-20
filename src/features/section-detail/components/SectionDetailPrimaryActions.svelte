<script lang="ts">
import CalendarIcon from "@lucide/svelte/icons/calendar";
import PencilIcon from "@lucide/svelte/icons/pencil";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import type { SectionSubscriptionCopy } from "@/features/section-detail/server/section-detail-page-copy";
import type { SubscriptionKind } from "@/features/subscriptions/lib/subscription-kind";

type SectionActionsCopy = {
  addToCalendar: string;
  subscriptions: SectionSubscriptionCopy;
};

export let onOpenCalendar: () => void;
export let onOpenSubscribe: () => void;
export let retired = false;
export let sectionCopy: SectionActionsCopy;
export let stretched = false;
export let viewer: {
  isSubscribed?: boolean;
  subscriptionKind?: SubscriptionKind;
  loading?: boolean;
  failed?: boolean;
};
</script>

<div class={stretched ? "grid w-full" : "flex"}>
  {#if viewer.loading}
    <Skeleton class="h-9 w-28" />
  {:else if retired && !viewer.isSubscribed}
    <Button icon={CalendarIcon} variant="outline" onclick={onOpenCalendar}>{sectionCopy.addToCalendar}</Button>
  {:else if !viewer.failed && viewer.isSubscribed}
    <form class={stretched ? "w-full" : undefined} method="GET">
      <input name="subscribe" type="hidden" value="1" />
      <Button
        icon={PencilIcon}
        variant="outline"
        aria-label={sectionCopy.subscriptions.manageSubscription}
        class={stretched ? "w-full whitespace-normal" : "max-w-full whitespace-normal"}
        aria-haspopup="dialog"
        type="submit"
        onclick={(event) => {
          // Keep the GET form as a no-JavaScript deep-link fallback, but avoid
          // reloading the page when the local subscribe dialog is available.
          event.preventDefault();
          onOpenSubscribe();
        }}
      >
        <span class="min-w-0 [overflow-wrap:anywhere]">
          {viewer.subscriptionKind ? sectionCopy.subscriptions.kindEditor[viewer.subscriptionKind] : sectionCopy.subscriptions.manageSubscription}
        </span>
      </Button>
    </form>
  {/if}
</div>
