<script lang="ts">
import BellIcon from "@lucide/svelte/icons/bell";
import LogInIcon from "@lucide/svelte/icons/log-in";
import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
import { onMount } from "svelte";
import appIconUrl from "#lib/assets/life-ustc-icon-192.png";
import SignInButton from "#lib/components/SignInButton.svelte";
import {
  type ThemeMode,
  topbarActionClass,
} from "#lib/components/shell/layout-shell.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import * as Sidebar from "#lib/components/ui/sidebar/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import type {
  LayoutCopy,
  LayoutUserSummary,
} from "#lib/shell/layout-server-data.js";
import { WORKSPACE_NOTIFICATIONS_PATH } from "@/features/workspace/lib/workspace-nav";
import AppPreferencesMenu from "./AppPreferencesMenu.svelte";
import AppUserMenu from "./AppUserMenu.svelte";
import GlobalSearchTrigger from "./GlobalSearchTrigger.svelte";
import LocationNavigation from "./LocationNavigation.svelte";
import type { ShellLink } from "./types";

interface Props {
  breadcrumbs: ShellLink[];
  peers: ShellLink[];
  avatarFallback?: string;
  currentPathname?: string;
  searchPage?: boolean;
  profileHref?: string;
  setAccountMenuOpen: (open: boolean) => void;
  accountMenuOpen: boolean;
  closeMenus: () => void;
  copy: LayoutCopy;
  focused?: boolean;
  locale: "en-us" | "zh-cn";
  onOpenGlobalSearch: () => void;
  globalSearchShortcutLabel: string;
  setLocale: (locale: "en-us" | "zh-cn") => void;
  setThemeMode: (mode: ThemeMode) => void;
  themeMode: ThemeMode;
  user: LayoutUserSummary;
  viewerLoading?: boolean;
  unreadNoticeCount?: number;
  /** Hide the Sign in control when the visitor is already on the sign-in route. */
  hideSignIn?: boolean;
  homeHref?: string;
  homeLabel?: string;
}

let {
  breadcrumbs,
  peers,
  avatarFallback = "",
  currentPathname = "/",
  searchPage = false,
  profileHref = "/",
  setAccountMenuOpen,
  accountMenuOpen,

  closeMenus,
  copy,
  focused = false,
  locale,
  onOpenGlobalSearch,
  globalSearchShortcutLabel,
  setLocale,
  setThemeMode,
  themeMode,
  user,
  viewerLoading = false,
  unreadNoticeCount = 0,
  hideSignIn = false,
  homeHref = "/",
  homeLabel = copy.shell.discovery.home,
}: Props = $props();
const sidebar = Sidebar.useSidebar();
const onInbox = $derived(
  [
    WORKSPACE_NOTIFICATIONS_PATH,
    "/workspace/reminders",
    "/workspace/notice-keywords",
    "/workspace/campus",
  ].includes(currentPathname),
);
const inboxLabel = $derived(
  unreadNoticeCount
    ? `${copy.shell.inboxLabel}, ${copy.shell.inboxUnread.replace("{count}", String(unreadNoticeCount))}`
    : copy.shell.inboxLabel,
);

let menuButton = $state<HTMLButtonElement | null>(null);
let mounted = $state(false);

onMount(() => {
  mounted = true;
  document.dispatchEvent(new Event("life:topbar-ready"));
  if (menuButton?.hasAttribute("data-pending-menu-toggle")) {
    menuButton.removeAttribute("data-pending-menu-toggle");
    menuButton.click();
  }
});
</script>

<header
  data-shell-topbar
  class="@container/topbar bg-card/95 sticky top-0 z-20 shrink-0 border-b backdrop-blur"
>
  <div
    data-wide-peers={peers.length >= 4 || (peers.length >= 3 && locale === "en-us") || undefined}
    class="topbar-row flex min-h-[3.75rem] items-center gap-0.5 px-2 py-2 min-[360px]:gap-2 sm:px-4"
  >
    <a
      aria-label={`Life@USTC: ${homeLabel}`}
      class="hidden h-11 min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md font-semibold leading-none transition-opacity hover:opacity-75 min-[320px]:inline-flex px-1 sm:px-2 {focused
        ? ''
        : breadcrumbs.length ? 'hidden!' : 'md:hidden'}"
      data-shell-brand
      href={homeHref}
      title={homeLabel}
    >
      <img
        class="size-7 rounded-md"
        src={appIconUrl}
        alt=""
        aria-hidden="true"
      />
      <span class="hidden @min-[34rem]/topbar:inline">Life@USTC</span>
    </a>

    {#if !focused}
      <!-- The inline sidebar takes over the button at lg. -->
      <Sidebar.Trigger
        bind:ref={menuButton}
        data-topbar-menu=""
        aria-expanded={mounted && !sidebar.isMobile ? sidebar.open : sidebar.openMobile}
        aria-label={copy.shell.menu}
        title={sidebar.isMobile ? copy.shell.menu : copy.shell.toggleSidebar}
        class={`${topbarActionClass} lg:hidden`}
        onclick={closeMenus}
      />
    {/if}

    {#if !focused}
      <LocationNavigation {breadcrumbs} {peers} labels={copy.shell.primaryDestinations} />
    {/if}

    <div class="actions ml-auto flex shrink-0 items-center gap-0.5 min-[360px]:gap-2">
      {#if !focused && !searchPage}
        <GlobalSearchTrigger
          copy={copy.globalSearch}
          onOpen={onOpenGlobalSearch}
          shortcutLabel={globalSearchShortcutLabel}
        />
      {/if}
      {#if user}
        <a
          href={WORKSPACE_NOTIFICATIONS_PATH}
          class="{topbarActionClass} relative inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
          aria-label={inboxLabel}
          aria-current={onInbox ? "page" : undefined}
          title={inboxLabel}
          data-shell-inbox
          data-sveltekit-preload-data="off"
          onclick={closeMenus}
        >
          <BellIcon class="size-4" aria-hidden="true" />
          {#if unreadNoticeCount > 0}
            <span class="absolute end-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground" aria-hidden="true">{unreadNoticeCount > 99 ? "99+" : unreadNoticeCount}</span>
          {/if}
        </a>
      {/if}

      {#if viewerLoading}
        <Skeleton aria-hidden="true" class="size-11 rounded-full" />
      {:else if user}
        <AppUserMenu
          {avatarFallback}
          {closeMenus}
          {copy}
          {currentPathname}
          {profileHref}
          {setAccountMenuOpen}
          {accountMenuOpen}
          {locale}
          {setLocale}
          {setThemeMode}
          {themeMode}
          {user}
        />
      {:else}
        <DropdownMenu.Root open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
          <DropdownMenu.ButtonTrigger
            aria-label={copy.nav.settingsSections.preferences}
            title={copy.nav.settingsSections.preferences}
            data-shell-preferences
            class={topbarActionClass}
            size="icon"
            variant="ghost"
          >
            <SlidersHorizontalIcon class="size-5" aria-hidden="true" />
          </DropdownMenu.ButtonTrigger>
          <DropdownMenu.Content align="end" sideOffset={8} class="w-64 max-w-[calc(100vw-1rem)] max-h-[var(--available-height)] p-1.5">
            <AppPreferencesMenu {copy} {locale} {setLocale} {setThemeMode} {themeMode} />
          </DropdownMenu.Content>
        </DropdownMenu.Root>
        {#if !hideSignIn}
          <SignInButton class={topbarActionClass} variant="ghost" size="icon" aria-label={copy.menu.signIn} title={copy.menu.signIn} data-shell-sign-in>
            <LogInIcon class="size-5" aria-hidden="true" />
          </SignInButton>
        {/if}
      {/if}
    </div>
  </div>
</header>

<style>
  /* Keep the longer module names clear of the account and search controls. */
  @container topbar (width < 32rem) {
    .topbar-row[data-wide-peers] {
      flex-wrap: wrap;
      row-gap: 0;
    }

    .topbar-row[data-wide-peers] :global([data-mobile-peers]) {
      order: 1;
      flex-basis: 100%;
      max-width: 100%;
    }
  }

  /* Leave room for search and account actions when text is enlarged. */
  @container topbar (width < 22.5rem) {
    .topbar-row {
      flex-wrap: wrap;
      min-height: 60px;
      padding: 8px;
    }

    .topbar-row :global(:is([data-breadcrumbs],[data-mobile-peers])) {
      order: 1;
      flex-basis: 100%;
      max-width: 100%;
      overflow-x: auto;
    }

    .topbar-row,
    .actions {
      gap: 4px;
    }

    .topbar-row > :global(:is(button, a)),
    .actions :global(:is(button, a, [data-slot="skeleton"])) {
      --toolbar-face-inset: 4px;
      min-width: 44px;
      min-height: 44px;
      max-width: 56px;
      max-height: 56px;
    }

    .topbar-row img,
    .actions :global([data-slot="avatar"]) {
      max-width: 40px;
      max-height: 40px;
    }
  }
</style>
