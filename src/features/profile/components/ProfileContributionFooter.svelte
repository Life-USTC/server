<script lang="ts">
import { cn } from "#lib/utils.js";
import type { ProfileCopy } from "@/features/profile/lib/profile-copy";

type LegendItem = {
  className: string;
  label: string;
};

export let contributionLegend: LegendItem[];
export let copy: ProfileCopy["publicProfile"];
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
  <div class="flex flex-wrap items-center justify-end gap-2 text-muted-foreground text-xs">
    <span>{copy.contribution.less}</span>
    {#each contributionLegend as item}
      <span
        aria-label={item.label}
        class={cn("size-3 rounded-xs", item.className)}
        role="img"
      ></span>
    {/each}
    <span>{copy.contribution.more}</span>
  </div>
</div>
