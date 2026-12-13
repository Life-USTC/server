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
  openBulkImportDialog,
  openQuickAddDialog,
}: {
  signedData: SignedWorkspaceData;
  openBulkImportDialog: () => void;
  openQuickAddDialog: () => void;
} = $props();

const { subscriptions: copy, sectionDetail: sectionCopy } = $derived(
  signedData.copy,
);
let calendarLink: PersonalCalendarLinkButton;
onMount(() => {
  if (page.url.searchParams.get("calendarLink") === "1") calendarLink.open();
});
</script>

<div class="grid min-w-0 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
  {#if signedData.subscriptions?.subscriptions.length}
    <Button icon={BookPlus} class="w-full sm:w-auto" onclick={openQuickAddDialog}>
      {copy.quickAdd.title}
    </Button>
    <Button icon={ClipboardList} class="w-full sm:w-auto" variant="outline" onclick={openBulkImportDialog}>
      {copy.bulkImport.title}
    </Button>
  {/if}
  <PersonalCalendarLinkButton
    bind:this={calendarLink}
    buttonLabel={copy.iCalLink}
    className="w-full sm:w-auto"
    failureMessage={copy.optOutRetry}
    {sectionCopy}
    showIcon
    showSubscriptionsLink={false}
    subscriptionCalendarUrl={signedData.calendarSubscriptionUrl ?? ""}
    calendarLinkState={signedData.calendarLinkState}
  />
</div>
