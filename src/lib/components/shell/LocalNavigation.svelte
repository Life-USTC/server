<script lang="ts">
import { page } from "$app/state";
import { isShellLinkActive } from "./navigation";
import { revealNavigationLink } from "./reveal-navigation-link";
import type { ShellLink } from "./types";

let { links, label }: { links: ShellLink[]; label: string } = $props();

function active(link: ShellLink) {
  if (link.detail) return isShellLinkActive(link, page.url);
  const path = page.url.pathname;
  return (
    !links.some(
      (other) =>
        other.href !== link.href &&
        other.href.length > link.href.length &&
        (path === other.href || path.startsWith(`${other.href}/`)),
    ) &&
    (path === link.href || path.startsWith(`${link.href}/`))
  );
}
</script>

{#if links.length}
  <nav aria-label={label} data-local-navigation class="flex min-w-0 gap-3 overflow-x-auto border-b sm:gap-5">
    {#each links as link (link.href)}
      {@const selected = active(link)}
      <a {@attach selected ? revealNavigationLink : undefined} class="flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-1 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary-text aria-[current=page]:font-semibold aria-[current=page]:text-primary-text"
        aria-current={selected ? "page" : undefined} href={link.href} data-detail-page={link.detail?.tab}>
        {#if link.icon}<link.icon class="hidden size-4 sm:inline" aria-hidden="true" />{/if}
        {link.label}
      </a>
    {/each}
  </nav>
{/if}
