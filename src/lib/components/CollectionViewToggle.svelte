<script lang="ts">
import CardsIcon from "@lucide/svelte/icons/layout-grid";
import TableIcon from "@lucide/svelte/icons/table-2";
import { Button } from "#lib/components/ui/button/index.js";
import * as Tooltip from "#lib/components/ui/tooltip/index.js";

type View = "cards" | "list";

let {
  view,
  copy,
  onChange,
}: {
  view: View;
  copy: { label: string; cards: string; table: string };
  onChange: (view: View) => void;
} = $props();

const options = $derived([
  { value: "cards", icon: CardsIcon, label: copy.cards },
  { value: "list", icon: TableIcon, label: copy.table },
] as const);
</script>

<div role="group" aria-label={copy.label} class="inline-flex shrink-0 rounded-full border bg-card p-0.5">
  {#each options as option (option.value)}
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet render({ props })}
          <Button {...props} size="icon-sm" class="pointer-coarse:size-11" variant={view === option.value ? "secondary" : "ghost"} icon={option.icon} aria-label={option.label} aria-pressed={view === option.value} onclick={() => onChange(option.value)} />
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{option.label}</Tooltip.Content>
    </Tooltip.Root>
  {/each}
</div>
