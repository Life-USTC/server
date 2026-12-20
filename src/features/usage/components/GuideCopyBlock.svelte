<script lang="ts">
import CopyIcon from "@lucide/svelte/icons/copy";
import type { Snippet } from "svelte";
import type { createCopyFeedback } from "#lib/browser/copy-feedback.svelte.js";
import { Button } from "#lib/components/ui/button/index.js";
import { cn } from "#lib/utils.js";
import ManualCopy from "./ManualCopy.svelte";

let {
  clipboard,
  labels,
  subject,
  value,
  copyKey = value,
  label = labels.copy,
  children,
  class: className,
}: {
  clipboard: ReturnType<typeof createCopyFeedback>;
  labels: { copy: string; copied: string; manual: string };
  subject: string;
  value: string;
  copyKey?: string;
  label?: string;
  children: Snippet;
  class?: string;
} = $props();
</script>

<Button
  size="block"
  variant="outline"
  class={cn("disabled:pointer-events-auto disabled:cursor-text disabled:select-text disabled:opacity-100", className)}
  disabled={!clipboard.ready}
  onclick={() => clipboard.copy(copyKey, value, labels.copied, subject)}
>
  {@render children()}
  <span class="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs group-hover:text-foreground group-disabled/button:invisible">
    <CopyIcon data-icon="inline-end" />
    <span class="sr-only sm:not-sr-only">{label}</span>
  </span>
</Button>
{#if clipboard.failedKey === copyKey}
  <ManualCopy label={labels.manual} {value} />
{/if}
