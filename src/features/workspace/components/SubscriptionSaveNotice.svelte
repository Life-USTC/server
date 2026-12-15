<script lang="ts">
import type { SubscriptionDraft } from "../lib/subscription-draft.svelte";

let { draft }: { draft: SubscriptionDraft } = $props();

function focusResult(element: HTMLElement) {
  element.focus();
}
</script>

{#if draft.result}
  <p
    role="status"
    tabindex="-1"
    {@attach focusResult}
    class="grid scroll-mt-20 gap-1 rounded-lg px-4 py-3 text-sm {draft.result.partial
      ? 'border border-warning/30 bg-warning/10'
      : 'bg-primary/10 text-primary-text'}"
  >
    <span class="font-medium">{draft.result.summary}</span>
    {#if draft.result.partial}
      <span>{draft.options().copy.bulkImport.partialSave}</span>
    {/if}
  </p>
{/if}
