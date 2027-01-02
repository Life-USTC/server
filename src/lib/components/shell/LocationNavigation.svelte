<script lang="ts">
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { page } from "$app/state";
import {
  isShellLinkActive,
  isShellLinkAncestor,
  keepCurrentModule,
} from "./navigation";
import { revealNavigationLink } from "./reveal-navigation-link";
import type { ShellLink } from "./types";

let {
  breadcrumbs,
  peers,
  labels,
}: {
  breadcrumbs: ShellLink[];
  peers: ShellLink[];
  labels: LayoutCopy["shell"]["primaryDestinations"];
} = $props();
</script>

{#if peers.length}
  <nav aria-label={labels.siblings} class="flex min-w-0 flex-1 self-stretch overflow-x-auto lg:hidden" data-mobile-peers>
    {#each peers as link (link.href)}
      {@const selected = isShellLinkActive(link, page.url)}
      {@const location = !selected && isShellLinkAncestor(link, page.url)}
      <a {@attach selected || location ? revealNavigationLink : undefined} href={link.href} onclickcapture={keepCurrentModule}
        class="flex min-h-11 shrink-0 items-center justify-center border-b-2 border-transparent px-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary-text aria-[current=page]:font-semibold aria-[current=page]:text-primary-text aria-[current=location]:border-primary-text aria-[current=location]:font-semibold aria-[current=location]:text-primary-text"
        aria-current={selected ? "page" : location ? "location" : undefined}
      >{link.label}</a>
    {/each}
  </nav>
{/if}
{#if breadcrumbs.length}
  <nav aria-label={labels.breadcrumb} class="min-w-0 flex-1 items-center gap-1 px-1 text-sm text-muted-foreground {peers.length ? 'hidden lg:flex' : 'flex'}" data-breadcrumbs>
    {#each breadcrumbs as link, index (index)}
      {@const current = index === breadcrumbs.length - 1}
      {#if index > 0}
        <ChevronRightIcon aria-hidden="true" class="size-4 shrink-0 {index === 1 && breadcrumbs.length > 2 ? 'max-lg:hidden' : ''}" />
      {/if}
      {#if current}
        <span aria-current="page" class="truncate font-semibold text-foreground" title={link.label}>{link.labelLines?.[0] ?? link.label}</span>
      {:else if link.href}
        <a class="flex min-h-11 shrink-0 items-center hover:text-primary-text hover:underline" href={link.href}>{link.label}</a>
      {:else}
        <span class="shrink-0 {breadcrumbs.length > 2 ? 'max-lg:hidden' : ''}">{link.label}</span>
      {/if}
    {/each}
  </nav>
{/if}
