<script lang="ts">
import CheckIcon from "@lucide/svelte/icons/check";
import CopyIcon from "@lucide/svelte/icons/copy";
import type { Snippet } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { cn } from "#lib/utils.js";
import type { createGuideClipboard } from "../lib/guide-clipboard.svelte.js";
import ManualCopy from "./ManualCopy.svelte";

let {
  clipboard,
  labels,
  value,
  copyKey = value,
  label = labels.copy,
  children,
  class: className,
}: {
  clipboard: ReturnType<typeof createGuideClipboard>;
  labels: { copy: string; copied: string; manual: string };
  value: string;
  copyKey?: string;
  label?: string;
  children: Snippet;
  class?: string;
} = $props();

const copied = $derived(clipboard.copiedKey === copyKey);
</script>

<Button
  size="block"
  variant="outline"
  class={cn("disabled:pointer-events-auto disabled:cursor-text disabled:select-text disabled:opacity-100", className)}
  disabled={!clipboard.ready}
  onclick={() => clipboard.copy(copyKey, value)}
>
  {@render children()}
  <span class="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs group-hover:text-foreground group-disabled/button:invisible">
    {#if copied}
      <CheckIcon data-icon="inline-end" />
    {:else}
      <CopyIcon data-icon="inline-end" />
    {/if}
    <span class="sr-only sm:not-sr-only sm:inline-grid">
      <span class="col-start-1 row-start-1" class:invisible={copied} aria-hidden={copied}>{label}</span>
      {#if copied}
        <span class="col-start-1 row-start-1">{labels.copied}</span>
      {/if}
    </span>
  </span>
</Button>
{#if clipboard.manual?.key === copyKey}
  <ManualCopy label={labels.manual} value={clipboard.manual.value} />
{/if}
