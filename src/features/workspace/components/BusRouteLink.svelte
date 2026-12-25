<script lang="ts">
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import { Button } from "#lib/components/ui/button/index.js";
import type { BusRouteSummary } from "@/features/bus/lib/bus-types";

interface Props {
  route: BusRouteSummary;
  highlighted?: number[];
  onRoute: () => void;
}
let { route, highlighted = [], onRoute }: Props = $props();
</script>

<Button variant="ghost" size="block" class="h-auto min-h-11 min-w-0 justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-left font-normal whitespace-normal hover:bg-primary/10"
  data-bus-route={route.id} onclick={onRoute}>
  <span class="wrap-anywhere">{#each route.stops as { campus, stopOrder }, index (stopOrder)}{#if index > 0}{" → "}{/if}{#if highlighted.includes(campus.id)}<strong class="font-semibold text-primary-text">{campus.namePrimary}</strong>{:else}{campus.namePrimary}{/if}{/each}</span>
  <ChevronRightIcon class="shrink-0 text-primary-text" />
</Button>
