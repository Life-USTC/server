<script lang="ts">
import type { Snippet } from "svelte";
import ModelLabel from "#lib/components/ModelLabel.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import type { ModelIconName } from "#lib/model-icons.js";

let {
  title,
  model,
  courseName,
  prefix,
  badge,
  children,
  done = false,
  decorativePrefix = false,
}: {
  title: string;
  model?: ModelIconName;
  courseName?: string;
  prefix?: string;
  badge?: string;
  children?: Snippet;
  done?: boolean;
  decorativePrefix?: boolean;
} = $props();
</script>

{#snippet titleLine()}
  {#if prefix && prefix !== title}<span class={model ? "sr-only" : "font-normal text-muted-foreground"} aria-hidden={decorativePrefix ? "true" : undefined}>{prefix}｜</span>{/if}<span class={{ "line-through": done }}>{title}</span>
  {#if badge}
    <Badge variant="secondary" class="align-middle">{badge}</Badge>
  {/if}
  {@render children?.()}
{/snippet}

{#if model}
  <ModelLabel {model}>
    {@render titleLine()}
    {#if courseName}<small class="record-meta mt-1 block">{courseName}</small>{/if}
  </ModelLabel>
{:else}
  {@render titleLine()}
{/if}
