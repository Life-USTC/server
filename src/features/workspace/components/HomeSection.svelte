<script lang="ts">
import * as Card from "#lib/components/ui/card/index.js";
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import type { Component, Snippet } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { isDemoNavigationDestination } from "@/features/demo/lib/demo-navigation";

let {
  title,
  icon: Icon,
  href,
  linkLabel,
  meta,
  demo = false,
  busy,
  testId,
  children,
}: {
  title: string;
  icon: Component;
  href?: string;
  linkLabel?: string;
  meta?: string;
  demo?: boolean;
  busy?: boolean;
  testId?: string;
  children: Snippet;
} = $props();

const disabled = $derived(demo && !!href && !isDemoNavigationDestination(href));
</script>

<Card.Root class="@container/home-card grid min-w-0 content-start gap-3 px-4 sm:px-5" data-testid={testId} aria-busy={busy}>
  <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1" data-home-card-header>
    <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
    <h2 class="section-heading flex min-w-0 items-center gap-2">
      <Icon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="min-w-0 break-words">{title}</span>
    </h2>
    {#if meta}<span class="record-meta">{meta}</span>{/if}
    </div>
    {#if href && linkLabel}
    <Button
      class="h-auto min-h-6 gap-0.5 px-0 text-muted-foreground md:min-h-6"
      href={disabled ? undefined : href}
      {disabled}
      aria-describedby={disabled ? "demo-unavailable" : undefined}
      size="sm"
      variant="link"
    >
      {linkLabel}
      <ChevronRightIcon class="size-4" aria-hidden="true" />
    </Button>
    {/if}
  </div>
  {@render children()}
</Card.Root>
