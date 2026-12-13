<script lang="ts">
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import SubscriptionAddDialog from "./SubscriptionAddDialog.svelte";
import SubscriptionsList from "./SubscriptionsList.svelte";
import SubscriptionsTabToolbar from "./SubscriptionsTabToolbar.svelte";
import WorkspaceNoSubscriptionsState from "./WorkspaceNoSubscriptionsState.svelte";

let { signedData }: { signedData: SignedWorkspaceData<"subscriptions"> } =
  $props();
const { copy, subscriptions, locale } = $derived(signedData);
const sections = $derived(
  subscriptions?.subscriptions.flatMap(
    (subscription) => subscription.sections,
  ) ?? [],
);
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
  <section class="grid min-w-0 gap-4">
    <SubscriptionsTabToolbar {signedData} hasSections={sections.length > 0} {openBulkImportDialog} {openQuickAddDialog} />
    {#if sections.length}
      <SubscriptionsList {sections} {copy} {locale} />
    {:else}
      <WorkspaceNoSubscriptionsState
        title={labels.noSubscriptions}
        description={labels.noSubscriptionsDescription}
        actions={[
          {label: labels.quickAdd.title, onclick: openQuickAddDialog},
          {label: labels.bulkImport.title, onclick: openBulkImportDialog, variant: "outline"},
          {href: "/catalog/sections", label: labels.browseSections, variant: "outline"},
          {href: "/catalog/courses", label: labels.browseCourses, variant: "ghost"},
        ]}
      />
    {/if}
  </section>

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
