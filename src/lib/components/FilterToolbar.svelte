<script lang="ts">
import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
import type { Snippet } from "svelte";
import { toolbarControlClass } from "#lib/components/toolbar-control.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Sheet from "#lib/components/ui/sheet/index.js";
import { IsMobile } from "#lib/hooks/is-mobile.svelte.js";
import { cn } from "#lib/utils.js";
import { afterNavigate } from "$app/navigation";

let {
  primary,
  advanced,
  advancedFooter,
  actions,
  filterTitle = "",
  closeLabel,
  activeCount = 0,
  open = $bindable(false),
  disabled = false,
  showFilterLabel = false,
  advancedBeforeActions = false,
}: {
  primary: Snippet;
  advanced?: Snippet;
  advancedFooter?: Snippet;
  actions?: Snippet;
  filterTitle?: string;
  closeLabel?: string;
  activeCount?: number;
  open?: boolean;
  disabled?: boolean;
  showFilterLabel?: boolean;
  advancedBeforeActions?: boolean;
} = $props();

const narrow = new IsMobile();

afterNavigate(({ shallow, type }) => {
  if (type === "form") return;
  if (shallow && type === "goto") return;

  open = false;
});
</script>

<div class="compact-toolbar @container/filters flex min-w-0 flex-wrap items-end gap-2 [&>[data-slot=search-field]]:basis-[min(100%,8rem)]" data-slot="filter-toolbar">
  {@render primary()}
  {#if advanced}
    <Sheet.Root bind:open>
      <Sheet.Trigger>
        {#snippet render({ props })}
          <Button {...props} aria-expanded={open} type="button" variant="outline" class={cn(toolbarControlClass, !advancedBeforeActions && "order-2 md:order-4")} {disabled}>
            <SlidersHorizontalIcon data-icon="inline-start" aria-hidden="true" />
            <span class={cn(!showFilterLabel && "max-md:sr-only @max-[22rem]/filters:sr-only")}>{filterTitle}</span>
            {#if activeCount}<Badge variant="secondary">{activeCount}</Badge>{/if}
          </Button>
        {/snippet}
      </Sheet.Trigger>
      <Sheet.Content {closeLabel} side={narrow.current ? "bottom" : "right"} class={narrow.current ? "max-h-[85dvh] gap-0 overflow-hidden rounded-t-xl p-0" : "gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"}>
        <div data-slot="sheet-header" class="shrink-0 border-b pr-12">
          <Sheet.Title>{filterTitle}</Sheet.Title>
          <Sheet.Description class="sr-only">{filterTitle}</Sheet.Description>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto p-4">{@render advanced()}</div>
        {#if advancedFooter}
          <div class="shrink-0 border-t p-4">{@render advancedFooter()}</div>
        {/if}
      </Sheet.Content>
    </Sheet.Root>
  {/if}
  {#if actions}
    <div class={cn("flex flex-wrap items-center gap-2", advancedBeforeActions && "order-last")}>
      {@render actions()}
    </div>
  {/if}
</div>
