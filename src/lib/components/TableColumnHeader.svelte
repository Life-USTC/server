<script lang="ts">
import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
import FilterIcon from "@lucide/svelte/icons/filter";
import type { Snippet } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Popover from "#lib/components/ui/popover/index.js";
import { afterNavigate } from "$app/navigation";

let {
  label,
  active = false,
  disabled = false,
  sort = null,
  open = $bindable(false),
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  sort?: "asc" | "desc" | null;
  open?: boolean;
  children: Snippet;
} = $props();

afterNavigate(({ shallow, type }) => {
  if (shallow && type === "goto") return;
  open = false;
});
</script>

<div class="flex min-w-0" data-slot="table-column-header">
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet render({ props })}
        <Button {...props} {disabled} variant="ghost" class="-mx-2 border-0 justify-start rounded-md px-2 font-normal data-[active=true]:text-primary-text md:px-2" data-active={active || sort ? "true" : undefined}>
          <span>{label}</span>
          {#if sort === "asc"}
            <ArrowUpIcon data-icon="inline-end" aria-hidden="true" />
          {:else if sort === "desc"}
            <ArrowDownIcon data-icon="inline-end" aria-hidden="true" />
          {:else if active}
            <FilterIcon data-icon="inline-end" aria-hidden="true" />
          {:else}
            <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
          {/if}
        </Button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content align="start" role="dialog" aria-label={label} class="w-80 max-w-[calc(100vw-2rem)] overflow-y-auto" style="max-height: min(70dvh, var(--available-height))">
      {@render children()}
    </Popover.Content>
  </Popover.Root>
</div>
