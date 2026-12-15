<script lang="ts">
import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
import { tick } from "svelte";
import appIconUrl from "#lib/assets/life-ustc-icon-192.png";
import * as Sidebar from "#lib/components/ui/sidebar/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { cn } from "#lib/utils.js";
import { preloadData } from "$app/navigation";
import {
  displayNavigationScope,
  isCurrentScopeLink,
  type NavigationScope,
  navigationScopeChildren,
  primaryDestination,
} from "./navigation-scopes";
import SettingsGlyph from "./SettingsGlyph.svelte";
import type { ShellLink } from "./types";

let {
  copy,
  currentPathname,
  footerLinks,
  homeHref = "/",
  isActiveLink,
  isAncestorLink,
  scopes,
  currentScope,
  navigationOwnerKey,
}: {
  copy: LayoutCopy;
  currentPathname: string;
  footerLinks: ShellLink[];
  homeHref?: string;
  isActiveLink: (link: ShellLink) => boolean;
  isAncestorLink: (link: ShellLink) => boolean;
  scopes: Record<string, NavigationScope>;
  currentScope: string;
  navigationOwnerKey: string;
} = $props();
const navigationRow =
  "h-auto min-h-11 rounded-lg py-2 lg:min-h-9 [&>span]:whitespace-normal! [&>span]:[overflow-wrap:anywhere]";
const sidebar = Sidebar.useSidebar();
const compactTooltips = $derived(
  !sidebar.isMobile && sidebar.state === "collapsed",
);
let preview = $state<{ owner: string; level: string } | null>(null);
const currentLevel = $derived(displayNavigationScope(scopes, currentScope));
const level = $derived(
  preview?.owner === navigationOwnerKey ? preview.level : currentLevel,
);
const scope = $derived(scopes[level] ?? scopes.root);
const parentScope = $derived(scope.parent ? scopes[scope.parent] : undefined);
const scopeGroups = $derived(
  scope.groups.map((group) => ({
    ...group,
    entries: group.links.map((link) => ({
      link,
      children: scope.directoryCurrentHref
        ? (link.items ?? [])
        : navigationScopeChildren(scopes, level, link),
    })),
  })),
);
const scopeLinks = $derived(
  scope.directoryCurrentHref
    ? []
    : scopeGroups.flatMap((group) =>
        group.entries.flatMap(({ link, children }) => [link, ...children]),
      ),
);
// Local directories with only leaf links keep those links under the parent
// navigation control so an expanded sidebar retains both levels.
const localDirectory = $derived(
  Boolean(
    parentScope &&
      !scopeGroups.some((group) =>
        group.entries.some(({ children }) => children.length),
      ),
  ),
);
let nav: HTMLElement;
$effect(() => {
  const owner = navigationOwnerKey;
  return () => {
    if (preview?.owner === owner) preview = null;
  };
});
function changeLevel(next: string) {
  const owner = navigationOwnerKey;
  preview = { owner, level: next };
  void tick().then(() => {
    if (
      owner !== navigationOwnerKey ||
      !nav?.isConnected ||
      (sidebar.isMobile && !sidebar.openMobile)
    )
      return;
    const target =
      nav.querySelector<HTMLButtonElement>("[data-local-navigation-back]") ??
      nav.querySelector<HTMLAnchorElement>("[aria-current]") ??
      nav.querySelector<HTMLAnchorElement>(
        '[data-sidebar="menu-button"][href]',
      );
    target?.focus();
  });
}
function revealCurrent(node: HTMLElement, active: boolean) {
  let current = false;
  let cancel = () => {};
  // A pathname change retires the old reveal owner, even if its boolean stays true.
  $effect(() => {
    currentPathname;
    return cancel;
  });
  function reveal(next: boolean) {
    if (next === current) return;
    current = next;
    cancel();
    if (!next) return;
    const owner = node.closest("nav[data-shell-navigation]");
    const viewport = node.closest('[data-slot="sidebar-content"]');
    const flow = node.closest('[data-slot="sidebar-flow"]');
    if (!owner || !viewport || !flow) return;
    const pathname = currentPathname;
    const sheet = node.closest('[data-sidebar="sidebar"][data-mobile="true"]');
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    const stop = () => {
      cancelled = true;
      observer?.disconnect();
      for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
        owner.removeEventListener(type, stop, true);
      viewport.removeEventListener("focusin", onFocus, true);
    };
    const onFocus = (event: Event) => {
      if (event.target !== node) stop();
    };
    cancel = stop;
    // User navigation takes ownership; background data cannot restart this owner.
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
      owner.addEventListener(type, stop, { capture: true, passive: true });
    viewport.addEventListener("focusin", onFocus, true);
    void tick().then(() => {
      if (cancelled) return;
      observer = new ResizeObserver(() => {
        if (
          cancelled ||
          !node.isConnected ||
          currentPathname !== pathname ||
          node.closest("nav[data-shell-navigation]") !== owner ||
          node.closest('[data-slot="sidebar-content"]') !== viewport ||
          node.closest('[data-slot="sidebar-flow"]') !== flow ||
          (sheet && !sheet.hasAttribute("data-open")) ||
          node.closest('[data-slot="collapsible-panel"][data-closed]')
        ) {
          stop();
          return;
        }
        const item = node.getBoundingClientRect();
        const box = viewport.getBoundingClientRect();
        const style = getComputedStyle(viewport);
        const left = Math.max(
          0,
          box.left + Number.parseFloat(style.borderLeftWidth),
        );
        const right = Math.min(
          innerWidth,
          box.right - Number.parseFloat(style.borderRightWidth),
        );
        const top = Math.max(
          0,
          box.top + Number.parseFloat(style.borderTopWidth),
        );
        const bottom = Math.min(
          innerHeight,
          box.bottom - Number.parseFloat(style.borderBottomWidth),
        );
        if (
          item.left < left ||
          item.right > right ||
          item.top < top ||
          item.bottom > bottom
        )
          node.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
      observer.observe(flow);
      observer.observe(viewport);
    });
  }
  reveal(active);
  return { update: reveal, destroy: () => cancel() };
}

function preloadScheduleOnHover(
  event: PointerEvent & { currentTarget: HTMLAnchorElement },
) {
  if (event.pointerType !== "mouse" || !navigator.onLine) return;
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  if (connection?.saveData) return;
  const anchor = event.currentTarget;
  const href = anchor.href;
  const listeners = new AbortController();
  const timer = window.setTimeout(() => {
    listeners.abort();
    if (
      navigator.onLine &&
      anchor.isConnected &&
      anchor.href === href &&
      anchor.matches(":hover") &&
      location.href !== href
    ) {
      void preloadData(href).catch(() => {});
    }
  }, 150);
  function cancel() {
    window.clearTimeout(timer);
    listeners.abort();
  }
  anchor.addEventListener("pointerleave", cancel, { signal: listeners.signal });
  anchor.addEventListener("pointerdown", cancel, { signal: listeners.signal });
}
function containsCurrent(link: ShellLink): boolean {
  return (
    link.href === scope.directoryCurrentHref ||
    Boolean(link.items?.some(containsCurrent))
  );
}
</script>

{#snippet directoryEntry(link: ShellLink, depth: number)}
  <li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item">
    {@render entry(link, depth)}
    {#if link.items?.length}
      <ul class="ms-3 border-s border-sidebar-border ps-2 group-data-[collapsible=icon]:hidden">
        {#each link.items as child (child.href)}
          {@render directoryEntry(child, depth + 1)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

{#snippet entry(link: ShellLink, depth: number)}
  {@const active = scope.directoryCurrentHref ? link.href === scope.directoryCurrentHref : (level !== "root" || new URL(link.href, "https://navigation.invalid").pathname === currentPathname) && isCurrentScopeLink(link, scopeLinks, isActiveLink)}
  {@const ancestor = !active && ((scope.directoryCurrentHref && containsCurrent(link)) || isActiveLink(link) || isAncestorLink(link) || (depth === 0 && level === "root" && primaryDestination(currentPathname) === link.id))}
  <div class="relative">
    <Sidebar.MenuButton
      isActive={active}
      tooltipContent={compactTooltips ? link.label : undefined}
      class={cn(
        navigationRow,
        active && "bg-accent text-accent-foreground ring-1 ring-inset ring-sidebar-border",
        ancestor && "font-medium text-sidebar-foreground",
        link.badge != null && link.badge > 0 && "pe-14!",
      )}
      data-shell-ancestor={ancestor ? "true" : undefined}
    >
      {#snippet child({ props })}
        {#if link.disabledReason}
          <button {...props} type="button" disabled aria-label={link.label} title={link.disabledReason} data-navigation-depth={depth}>
            {@render linkLabel(link, depth)}
          </button>
        {:else}
          <a {...props} href={link.href} data-detail-page={link.detail?.tab}
            onpointerenter={!active && link.detail?.kind === "section" && link.detail.tab === "schedule" ? preloadScheduleOnHover : undefined}
            data-navigation-depth={depth}
            aria-label={link.ariaLabel ?? link.labelLines?.join("") ?? link.label}
            aria-current={active ? "page" : ancestor ? "location" : undefined}
            use:revealCurrent={active}
            onclick={() => sidebar.setOpenMobile(false)}
          >{@render linkLabel(link, depth)}</a>
        {/if}
      {/snippet}
    </Sidebar.MenuButton>
    {#if link.badge != null && link.badge > 0}
      <div data-slot="sidebar-menu-badge" data-sidebar="menu-badge" role="img" aria-label={link.badgeLabel} data-shell-count-value={link.badge}>{link.badge}</div>
    {/if}
  </div>
{/snippet}

{#snippet linkLabel(link: ShellLink, depth: number)}
  {#if link.icon}{@const Icon = link.icon}<Icon />{:else if link.glyph}<SettingsGlyph name={link.glyph} />{:else}<span class="size-4 shrink-0" aria-hidden="true"></span>{/if}
  <span class={cn("min-w-0 flex-1", depth === 0 && "font-medium", link.labelLines && "text-balance")}>
    {#if link.labelLines}
      {#each link.labelLines as line, index (index)}
        <span class={cn("block", index > 0 && "text-xs font-normal text-muted-foreground")}>{line}</span>
      {/each}
    {:else}
      {link.label}
    {/if}
  </span>
{/snippet}

{#snippet parentEntry()}
  {#if parentScope}
    <Sidebar.MenuButton class={navigationRow} tooltipContent={compactTooltips ? (scope.backHref ? copy.nav.backToNews : parentScope.label) : undefined}>
      {#snippet child({ props })}
        {#if scope.backHref}
          <a {...props} href={scope.backHref} onclick={() => sidebar.setOpenMobile(false)} data-local-navigation-back data-navigation-depth={0}>
            <ArrowLeftIcon /><span>{copy.nav.backToNews}</span>
          </a>
        {:else}
          <button {...props} type="button" data-local-navigation-back data-navigation-depth={0} onclick={() => changeLevel(parentScope.id)}>
            <ArrowLeftIcon /><span>{parentScope.label}</span>
          </button>
        {/if}
      {/snippet}
    </Sidebar.MenuButton>
  {/if}
{/snippet}

{#snippet localGroups()}
  {#each scopeGroups as group (group.id ?? group.label)}
    <div data-slot="sidebar-group" data-sidebar="group">
      {#if level !== "root" && !group.links.some((link) => link.label === group.label)}
        <div data-slot="sidebar-group-label" data-sidebar="group-label" class="group-data-[collapsible=icon]:hidden">{group.label}</div>
      {/if}
      <div data-slot="sidebar-group-content" data-sidebar="group-content">
        <ul data-slot="sidebar-menu" data-sidebar="menu">
          {#each group.entries as { link, children } (link.href)}
            {#if scope.directoryCurrentHref}
              {@render directoryEntry(link, localDirectory ? 1 : 0)}
            {:else}
              <li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item">
                {@render entry(link, localDirectory ? 1 : 0)}
                {#if children.length}
                  <ul data-slot="sidebar-menu-sub" data-sidebar="menu-sub">
                    {#each children as child (child.href)}
                      <li data-slot="sidebar-menu-sub-item" data-sidebar="menu-sub-item" class="group/menu-sub-item">{@render entry(child, 1)}</li>
                    {/each}
                  </ul>
                {/if}
              </li>
            {/if}
          {/each}
        </ul>
      </div>
    </div>
  {/each}
{/snippet}

<Sidebar.Root
  class={cn(!sidebar.isMobile && "max-lg:bottom-[calc(4rem+env(safe-area-inset-bottom))]! max-lg:h-auto!")}
  mobileTitle={scope.label}
  mobileDescription={copy.shell.menu}
  closeLabel={copy.shell.closeNavigation}
  collapsible="icon"
>
  <nav
    bind:this={nav}
    aria-label={scope.label}
    data-shell-navigation={sidebar.isMobile ? "mobile" : "desktop"}
    data-sidebar-level={level}
    data-shell-navigation-view={level}
    class="@container/navigation flex min-h-0 flex-1 flex-col"
  >
    <div data-slot="sidebar-header" data-sidebar="header" class={cn("gap-0 pb-0", sidebar.isMobile && "pr-12")}>
      <div class="flex items-center gap-2 group-data-[collapsible=icon]:flex-col">
        <ul data-slot="sidebar-menu" data-sidebar="menu" class="@container/brand min-w-0 flex-1">
          <li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item">
            <Sidebar.MenuButton class="h-11 group-data-[collapsible=icon]:p-1!" tooltipContent={compactTooltips ? "Life@USTC" : undefined}>
              {#snippet child({ props })}
                <a {...props} href={homeHref} id="app-logo" aria-label="Life@USTC" onclick={() => sidebar.setOpenMobile(false)}>
                  <img class="size-6 rounded-md" src={appIconUrl} alt="" aria-hidden="true" />
                  <span class="hidden @min-[8rem]/brand:inline">Life@USTC</span>
                </a>
              {/snippet}
            </Sidebar.MenuButton>
          </li>
        </ul>
        {#if !sidebar.isMobile}
          <Sidebar.Trigger
            aria-label={copy.shell.toggleSidebar}
            title={copy.shell.toggleSidebar}
            class="hidden size-11 group-data-[collapsible=icon]:w-8 lg:inline-flex"
          />
        {/if}
      </div>
      {#if parentScope && !localDirectory}
        <ul data-slot="sidebar-menu" data-sidebar="menu">
          <li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item">{@render parentEntry()}</li>
        </ul>
      {/if}
    </div>
    <div data-slot="sidebar-content" data-sidebar="content">
      {#key level}
      <div class="flex min-w-0 shrink-0 flex-col" data-slot="sidebar-flow" class:sidebar-level-enter={true}>
        {#if localDirectory}
          <ul data-slot="sidebar-menu" data-sidebar="menu" class="px-2">
            <li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item">
              {@render parentEntry()}
              <div class="ms-3 border-s border-sidebar-border group-data-[collapsible=icon]:ms-0 group-data-[collapsible=icon]:border-0">
                {@render localGroups()}
              </div>
            </li>
          </ul>
        {:else}
          {@render localGroups()}
        {/if}
      </div>
      {/key}
    </div>
  </nav>
  <div data-slot="sidebar-footer" data-sidebar="footer" class="max-h-[45%] shrink-0 overflow-y-auto border-t border-sidebar-border pb-[max(0.5rem,env(safe-area-inset-bottom))]">
    <nav
      aria-label={copy.shell.footerNavigation}
      class="grid grid-cols-2 gap-x-1 group-data-[collapsible=icon]:grid-cols-1"
      data-shell-legal-nav
    >
      {#each footerLinks as link (link.href)}
        <a
          href={link.href}
          rel={link.rel}
          target={link.target}
          title={link.label}
          aria-label={link.label}
          aria-current={isActiveLink(link) ? "page" : undefined}
          onclick={() => sidebar.setOpenMobile(false)}
          class="flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground lg:min-h-9 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          {#if link.icon}<link.icon class="size-3.5 shrink-0" aria-hidden="true" />{/if}
          <span class="[overflow-wrap:anywhere] group-data-[collapsible=icon]:hidden">{link.label}</span>
        </a>
      {/each}
    </nav>
  </div>
  {#if !sidebar.isMobile}<Sidebar.Rail label={copy.shell.toggleSidebar} />{/if}
</Sidebar.Root>


<style>
  /* Leave more of a narrow sidebar for the destination names. */
  @container navigation (width < 12rem) {
    [data-sidebar="menu-sub"] {
      margin-inline-start: 12px;
      padding-inline-start: 8px;
    }

    [data-sidebar="group"] {
      padding-inline: 8px;
    }

    [data-navigation-depth] {
      padding-inline-start: 8px;
      gap: 8px;
    }
  }

  .sidebar-level-enter {
    animation: sidebar-level-enter 180ms ease-out;
  }
  @keyframes sidebar-level-enter {
    from { opacity: 0; transform: translateX(-0.35rem); }
    to { opacity: 1; transform: translateX(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .sidebar-level-enter { animation: none; }
  }
</style>
