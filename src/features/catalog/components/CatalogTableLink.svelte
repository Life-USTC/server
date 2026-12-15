<script lang="ts">
import ModelIcon from "#lib/components/ModelIcon.svelte";
import type { ModelIconName } from "#lib/model-icons.js";
import { cn } from "#lib/utils.js";
import CatalogDetailIcon from "./CatalogDetailIcon.svelte";

export let href: string;
export let model: ModelIconName | undefined = undefined;
export let nowrap = false;
export let numeric = false;
export let mono = false;

let className = "";

export { className as class };
</script>

<a
  class={cn(
    "table-cell-action",
    nowrap && "whitespace-nowrap",
    numeric && "tabular-nums",
    mono && "font-mono",
    className,
  )}
  {href}
>
  {#if model}<ModelIcon {model} />{:else}<CatalogDetailIcon {href} />{/if}
  <slot />
</a>
