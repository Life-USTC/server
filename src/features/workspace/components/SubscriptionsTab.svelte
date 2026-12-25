<script lang="ts">
import { onMount } from "svelte";
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import { goto, replaceState } from "$app/navigation";
import { page } from "$app/state";
import SubscriptionAddDialog from "./SubscriptionAddDialog.svelte";
import SubscriptionsTabToolbar from "./SubscriptionsTabToolbar.svelte";

let { signedData }: { signedData: SignedWorkspaceData<"subscriptions"> } =
  $props();
const { copy, subscriptions, locale } = $derived(signedData);
const labels = $derived(copy.subscriptions);
let adding = $state<"quick" | "bulk" | null>(null);

let returnTab = $state<string>();
onMount(() => {
  const tab = page.url.hash.match(/^#bulk-(calendar|homeworks|exams)$/)?.[1];
  if (tab) {
    returnTab = tab;
    openBulkImportDialog();
    replaceState(page.url.pathname + page.url.search, page.state);
  }
});
function close(saved = false) {
  adding = null;
  if (saved && returnTab)
    void goto("/workspace/" + returnTab, { invalidateAll: true });
  returnTab = undefined;
}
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
      onClose={close}
    />
  {/if}
{/if}
