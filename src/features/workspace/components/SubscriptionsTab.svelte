<script lang="ts">
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import SubscriptionAddDialog from "./SubscriptionAddDialog.svelte";
import SubscriptionsList from "./SubscriptionsList.svelte";
import SubscriptionsTabToolbar from "./SubscriptionsTabToolbar.svelte";

let { signedData }: { signedData: SignedWorkspaceData } = $props();
const { copy, subscriptions } = $derived(signedData);
let adding = $state<"quick" | "bulk" | null>(null);

function openQuickAddDialog() {
  adding = "quick";
}

function openBulkImportDialog() {
  adding = "bulk";
}
</script>

{#if subscriptions}
  <section class="grid gap-4">
    <SubscriptionsTabToolbar {signedData} {openBulkImportDialog} {openQuickAddDialog} />
    <SubscriptionsList
      subscriptions={subscriptions.subscriptions}
      workspaceCopy={copy.workspace}
      sectionCopy={copy.sectionDetail}
      subscriptionsCopy={copy.subscriptions}
      {openBulkImportDialog}
      {openQuickAddDialog}
    />
  </section>

  {#if adding}
    <SubscriptionAddDialog
      mode={adding}
      {subscriptions}
      copy={copy.subscriptions}
      locale={signedData.locale}
      onClose={() => { adding = null; }}
    />
  {/if}
{/if}
