<script lang="ts">
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import SubscriptionAddDialog from "./SubscriptionAddDialog.svelte";
import SubscriptionsTabToolbar from "./SubscriptionsTabToolbar.svelte";

let { signedData }: { signedData: SignedWorkspaceData<"subscriptions"> } =
  $props();
const { copy, subscriptions, locale } = $derived(signedData);
const labels = $derived(copy.subscriptions);
let adding = $state<"quick" | "bulk" | null>(null);

function openQuickAddDialog() {
  adding = "quick";
}

function openBulkImportDialog() {
  adding = "bulk";
}
</script>

{#if subscriptions}
  <SubscriptionsTabToolbar {signedData} hasSections {openBulkImportDialog} {openQuickAddDialog} />

  {#if adding}
    <SubscriptionAddDialog
      mode={adding}
      {subscriptions}
      copy={labels}
      {locale}
      onClose={() => { adding = null; }}
    />
  {/if}
{/if}
