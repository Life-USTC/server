<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import type { Snippet } from "svelte";
import * as Card from "#lib/components/ui/card/index.js";

interface Props {
  title: string;
  description: string;
  guidance?: string;
  status?: number;
  children: Snippet;
}

let { title, description, guidance, status, children }: Props = $props();
</script>

<svelte:head><title>{title} - Life@USTC</title></svelte:head>

<section class="mx-auto grid min-h-[calc(100dvh-14rem)] w-full max-w-lg content-center py-6 sm:py-10">
  <Card.Root class="gap-0 py-0">
    <Card.Header class="gap-3 p-5 sm:p-6">
      <div class="flex items-center justify-between gap-3">
        <div class="grid size-10 place-items-center rounded-lg bg-subtle text-muted-foreground">
          <CircleAlert class="size-5" aria-hidden="true" />
        </div>
        {#if status}
          <span class="font-mono text-muted-foreground text-xs">HTTP {status}</span>
        {/if}
      </div>
      <h1 class="font-semibold text-2xl leading-tight tracking-tight [overflow-wrap:anywhere]">{title}</h1>
      <p class="text-muted-foreground text-sm leading-relaxed [overflow-wrap:anywhere]">{description}</p>
    </Card.Header>
    <Card.Content class="grid gap-4 border-t p-5 sm:p-6">
      {#if guidance}
        <p class="text-sm leading-relaxed">{guidance}</p>
      {/if}
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {@render children()}
      </div>
    </Card.Content>
  </Card.Root>
</section>
