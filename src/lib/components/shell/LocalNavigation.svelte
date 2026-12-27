<script lang="ts">
import { page } from "$app/state";
import { isShellLinkActive, shellNavigationPath } from "./navigation";
import { revealNavigationLink } from "./reveal-navigation-link";
import type { ShellLink } from "./types";

let {
  links,
  label,
  currentId,
}: { links: ShellLink[]; label: string; currentId?: string } = $props();

function active(link: ShellLink) {
  if (currentId) return currentId === link.id;
  if (link.detail) return isShellLinkActive(link, page.url);
  const path = shellNavigationPath(page.url);
  const target = link.href.split("?")[0];
  return (
    !links.some((other) => {
      const sibling = other.href.split("?")[0];
      return (
        sibling.length > target.length &&
        (path === sibling || path.startsWith(`${sibling}/`))
      );
    }) &&
    (path === target || path.startsWith(`${target}/`))
  );
}
</script>

{#if links.length}
  <nav aria-label={label} data-local-navigation class="flex min-w-0 gap-1 overflow-x-auto border-b sm:gap-2">
    {#each links as link (link.href)}
      {@const selected = active(link)}
      <a {@attach selected ? revealNavigationLink : undefined} class="flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-2 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current=page]:border-primary-text aria-[current=page]:font-semibold aria-[current=page]:text-primary-text"
        aria-current={selected ? "page" : undefined} href={link.href} data-detail-page={link.detail?.tab}>
        {#if link.icon}<link.icon class="hidden size-4 sm:inline" aria-hidden="true" />{/if}
        {link.label}
        {#if link.badge != null && link.badge > 0}
          <span class="min-w-5 rounded-full bg-foreground/10 px-1.5 text-center text-xs leading-5 font-medium tabular-nums text-foreground" aria-label={link.badgeLabel}>{link.badge}</span>
        {/if}
      </a>
    {/each}
  </nav>
{/if}
