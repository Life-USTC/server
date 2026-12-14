<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import type { Snippet } from "svelte";
import * as Card from "#lib/components/ui/card/index.js";

interface Props {
  title: string;
  description: string;
  guidance?: string;
  status?: number;
  compact?: boolean;
  children: Snippet;
}

let {
  title,
  description,
  guidance,
  status,
  compact = false,
  children,
}: Props = $props();
</script>

<svelte:head><title>{title} - Life@USTC</title></svelte:head>

<section class="mx-auto grid min-h-[calc(100dvh-14rem)] w-full max-w-lg content-center {compact ? 'py-1' : 'py-6 sm:py-10'}">
  <Card.Root class="gap-0 py-0">
    <Card.Header class={compact ? "gap-1.5 p-4 pb-0 sm:px-5" : "gap-3 p-5 sm:p-6"}>
      <div class={compact ? "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1" : "contents"}>
        <div class={compact ? "order-last" : "flex items-center justify-between gap-3"}>
          {#if !compact}
            <div class="grid size-10 place-items-center rounded-lg bg-subtle text-muted-foreground">
              <CircleAlert class="size-5" aria-hidden="true" />
            </div>
          {/if}
          {#if status}
            <span class="font-mono text-muted-foreground text-xs">HTTP {status}</span>
          {/if}
        </div>
        <h1 class="font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] {compact ? 'text-xl' : 'text-2xl'}">{title}</h1>
      </div>
      <p class="text-muted-foreground text-sm leading-relaxed [overflow-wrap:anywhere]">{description}</p>
    </Card.Header>
    <Card.Content class={compact ? "p-4 pt-3 sm:px-5" : "grid gap-4 border-t p-5 sm:p-6"}>
      {#if guidance}
        <p class="text-sm leading-relaxed">{guidance}</p>
      {/if}
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {@render children()}
      </div>
    </Card.Content>
  </Card.Root>
</section>
