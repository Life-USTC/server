<script lang="ts">
import type { YoungSourceFreshness } from "@/features/young/server/young-event-service";
import { youngDateTime } from "../lib/young-event-display";

interface Props {
  source: YoungSourceFreshness;
  labels: {
    sourceStaleNotice: string;
    sourceLastSync: string;
  };
}

let { source, labels }: Props = $props();

const syncedAt = $derived(youngDateTime(source.lastSyncedAt));
</script>

{#if source.status === "stale" && source.lastSyncedAt && syncedAt}
  <p class="min-w-0 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm" data-testid="young-source-stale">
    <span class="block">{labels.sourceStaleNotice}</span>
    <span class="mt-1 block text-xs text-muted-foreground">
      {labels.sourceLastSync} <time class="tabular-nums" datetime={source.lastSyncedAt}>{syncedAt}</time>
    </span>
  </p>
{/if}
