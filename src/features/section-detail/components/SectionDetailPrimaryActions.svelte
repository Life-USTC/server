<script lang="ts">
import BookmarkCheckIcon from "@lucide/svelte/icons/bookmark-check";
import BookmarkPlusIcon from "@lucide/svelte/icons/bookmark-plus";
import CalendarIcon from "@lucide/svelte/icons/calendar";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import type { SectionSubscriptionCopy } from "@/features/section-detail/server/section-detail-page-copy";
import type { SubscriptionKind } from "@/features/subscriptions/lib/subscription-kind";

type SectionActionsCopy = {
  addToCalendar: string;
  subscribeSuccess: string;
  subscribeLabel: string;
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
  {:else if !viewer.failed}
    <form class={stretched ? "w-full" : undefined} method="GET">
      <input name="subscribe" type="hidden" value="1" />
      <Button
        icon={viewer.isSubscribed ? BookmarkCheckIcon : BookmarkPlusIcon}
        variant={viewer.isSubscribed ? "secondary" : "default"}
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
          {viewer.isSubscribed && viewer.subscriptionKind
            ? `${sectionCopy.subscribeSuccess} · ${sectionCopy.subscriptions.kindEditor[viewer.subscriptionKind]}`
            : viewer.isSubscribed ? sectionCopy.subscribeSuccess : sectionCopy.subscribeLabel}
        </span>
      </Button>
    </form>
  {/if}
</div>
