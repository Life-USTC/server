<script lang="ts">
import BookPlus from "@lucide/svelte/icons/book-plus";
import ClipboardList from "@lucide/svelte/icons/clipboard-list";
import { onMount } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import { page } from "$app/state";
import PersonalCalendarLinkButton from "./PersonalCalendarLinkButton.svelte";

let {
  signedData,
  hasSections,
  openBulkImportDialog,
  openQuickAddDialog,
}: {
  signedData: SignedWorkspaceData<"subscriptions">;
  hasSections: boolean;
  openBulkImportDialog: () => void;
  openQuickAddDialog: () => void;
} = $props();

const { subscriptions: copy, sectionDetail: sectionCopy } = $derived(
  signedData.copy,
);
const actionClass =
  "h-auto min-h-11 min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere] max-sm:grow max-sm:px-2";
let calendarLink: PersonalCalendarLinkButton;
onMount(() => {
  if (page.url.searchParams.get("calendarLink") === "1") calendarLink.open();
});
</script>

<div class="flex min-w-0 flex-wrap items-center justify-end gap-2">
  {#if hasSections}
    <Button icon={BookPlus} class={actionClass} aria-label={copy.quickAdd.title} onclick={openQuickAddDialog}>
      <span class="sm:hidden">{copy.subscribeShort}</span>
      <span class="max-sm:hidden">{copy.quickAdd.title}</span>
    </Button>
    <Button icon={ClipboardList} class={actionClass} variant="outline" aria-label={copy.bulkImport.title} onclick={openBulkImportDialog}>
      <span class="sm:hidden">{copy.importShort}</span>
      <span class="max-sm:hidden">{copy.bulkImport.title}</span>
    </Button>
  {/if}
  <PersonalCalendarLinkButton
    recoveryCopy={copy.calendarRecovery}
    bind:this={calendarLink}
    buttonLabel={copy.iCalLink}
    compactLabel={hasSections ? copy.calendarShort : undefined}
    className={hasSections ? "max-sm:px-2" : "w-full sm:w-auto"}
    failureMessage={copy.optOutRetry}
    {sectionCopy}
    showIcon
    showSubscriptionsLink={false}
    subscriptionCalendarUrl={signedData.calendarSubscriptionUrl ?? ""}
    calendarLinkState={signedData.calendarLinkState}
  />
</div>
