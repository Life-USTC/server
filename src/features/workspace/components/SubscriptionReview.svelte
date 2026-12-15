<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import { formatMessage } from "@/shared/lib/format-message";
import { QUICK_SEARCH_LIMIT } from "../lib/subscription-client-actions";
import type { SubscriptionDraft } from "../lib/subscription-draft.svelte";
import SubscriptionChoices from "./SubscriptionChoices.svelte";

let {
  draft,
  showSelection = false,
}: { draft: SubscriptionDraft; showSelection?: boolean } = $props();

const { mode, copy, locale, subscribed } = $derived(draft.options());
const { quickAdd: quick, bulkImport: bulk } = $derived(copy);
const isQuick = $derived(mode === "quick");
const matches = $derived(draft.matches);
const resultCount = $derived(matches?.sections.length ?? 0);
const resultsLabel = $derived(
  formatMessage(
    resultCount === 1 ? quick.resultsLabelOne : quick.resultsLabel,
    { count: resultCount },
  ),
);
</script>

{#if matches}
  {#if resultCount}
    <fieldset class="grid min-w-0 gap-2">
      <legend class={isQuick || showSelection ? "pb-2 text-sm font-medium" : "sr-only"} aria-live="polite">
        {isQuick ? resultsLabel : draft.selectionTitle}
      </legend>
      {#if isQuick && resultCount === QUICK_SEARCH_LIMIT}
        <p class="text-xs text-muted-foreground">{quick.resultsDescription}</p>
      {/if}
      {#if matches.sections.every((section) => subscribed.has(section.id))}
        <p class="text-sm text-muted-foreground">{quick.allSubscribed}</p>
      {/if}
      <SubscriptionChoices
        {matches}
        {copy}
        {locale}
        {subscribed}
        bind:selected={draft.selected}
        disabled={draft.saving}
      />
    </fieldset>
  {:else}
    <CollectionEmpty
      variant="compact"
      title={isQuick ? quick.emptyTitle : bulk.noMatches}
      description={isQuick ? quick.emptyDescription : bulk.checkSemester}
    />
  {/if}
  {#if matches.unmatchedCodes.length}
    <div class="grid gap-1 rounded-lg bg-muted p-3 text-sm">
      <span class="font-medium">{formatMessage(bulk.unmatchedCodes, { count: matches.unmatchedCodes.length })}</span>
      {#each matches.unmatchedCodes as code (code)}
        {@const suggestions = matches.suggestions[code]}
        <div class="text-muted-foreground [overflow-wrap:anywhere]">
          <span class="font-mono text-xs">{code}</span>
          {#if suggestions?.length}
            <span>{formatMessage(bulk.suggestions, { codes: suggestions.join(", ") })}</span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
{/if}
