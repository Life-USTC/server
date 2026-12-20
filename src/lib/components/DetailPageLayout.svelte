<script lang="ts">
import type { Snippet } from "svelte";
import { cn } from "#lib/utils.js";
import { page } from "$app/state";
import { detailColumnsClass } from "./detail-layout";
import { getShellCopy } from "./shell/app-shell-actions";
import { detailNavigation } from "./shell/detail-navigation";
import LocalNavigation from "./shell/LocalNavigation.svelte";

let {
  header,
  children,
  aside,
}: {
  header: Snippet;
  children: Snippet;
  aside?: Snippet;
} = $props();
const shellCopy = getShellCopy();
const detail = $derived(
  detailNavigation(page.data, page.url.pathname, shellCopy()),
);
</script>
<section class="grid min-h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)] bg-card lg:h-full lg:min-h-0" data-slot="detail-page-layout">
  <div class="page-top-inset detail-frame-gutter border-b bg-card"><div class="page-frame page-frame-content">
    {@render header()}
    {#if detail}
      <LocalNavigation label={shellCopy().shell.detailNavigation.label} links={detail.current.items} />
    {/if}
  </div></div>
  <div class="detail-frame-gutter @container/detail min-h-0 min-w-0 lg:overflow-y-auto" data-detail-scroll-container>
    <div
      class={cn(
        "page-frame page-frame-content min-h-full py-4",
        aside && detailColumnsClass,
      )}
    >
      <div class="min-w-0" data-detail-reading-stream>{@render children()}</div>
      {#if aside}
        <aside class="grid min-w-0 gap-6 @[60rem]/detail:sticky @[60rem]/detail:top-4">{@render aside()}</aside>
      {/if}
    </div>
  </div>
</section>

<style>
  @media (min-width: 1024px) {
    :global([data-shell-detail-workspace="true"]) [data-slot="detail-page-layout"] {
      height: 100%;
      min-height: 0;
    }
  }
</style>
