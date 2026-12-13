<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onMount, setContext, untrack } from "svelte";
import { writable } from "svelte/store";
import { shouldRedirectIncompleteProfileToWelcome } from "#lib/auth/auth-routing.js";
import {
  isApplePlatform,
  isGlobalSearchShortcut,
} from "#lib/browser/page-search-shortcut.js";
import AppFooter from "#lib/components/shell/AppFooter.svelte";
import AppSidebar from "#lib/components/shell/AppSidebar.svelte";
import AppTopbar from "#lib/components/shell/AppTopbar.svelte";
import {
  loadStoredThemeMode,
  provideContentStatus,
  provideShellTheme,
  setStoredThemeMode,
} from "#lib/components/shell/app-shell-actions.js";
import {
  applyShellTheme,
  buildFooterLinks,
  isSignInPath,
  resolveAvatarFallback,
  resolveProfileHref,
  type ThemeMode,
} from "#lib/components/shell/layout-shell.js";
import RouteLoadingBar from "#lib/components/shell/RouteLoadingBar.svelte";
import * as Sidebar from "#lib/components/ui/sidebar/index.js";
import { setClientLocale } from "#lib/locale/client-locale.js";
import type {
  LayoutCopy,
  LayoutUserSummary,
} from "#lib/shell/layout-server-data.js";
import {
  type ClientShellNavigationType,
  getClientShellBootstrap,
  shouldRequestClientShellBootstrap,
  type WorkspaceNavigationSummary,
  workspaceNavigationFromPageData,
} from "#lib/shell/shell-bootstrap.js";
import {
  SHELL_VIEWER_CONTEXT,
  type ShellViewerState,
} from "#lib/shell/shell-viewer.js";
import { cn } from "#lib/utils.js";
import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
import { navigating, page as routePage } from "$app/state";
import AppPreferencesMenu from "./AppPreferencesMenu.svelte";
import { legacyDetailDestination } from "./detail-navigation";
import MobilePrimaryNavigation from "./MobilePrimaryNavigation.svelte";
import {
  buildShellNavGroups,
  isShellLinkActive,
  isShellLinkAncestor,
} from "./navigation";
import { buildNavigationScopes } from "./navigation-scopes";
import { shellPresentation } from "./shell-templates";
import {
  loadSidebarPreferences,
  saveSidebarPreferences,
} from "./sidebar-preferences";
import type { ShellLink } from "./types";

if (typeof window !== "undefined") {
  const originalFetch = window.fetch.bind(window);
  let navigationCache:
    | Promise<typeof import("#lib/shell/public-navigation-cache.js")>
    | undefined;
  window.addEventListener("pagehide", () => {
    void navigationCache?.then(({ clearPublicNavigationCache }) =>
      clearPublicNavigationCache(),
    );
  });
  window.fetch = (input, init) => {
    const raw = input instanceof Request ? input.url : String(input);
    if (!raw.includes("__data.json") && !raw.includes("/sign-out")) {
      return originalFetch(input, init);
    }
    navigationCache ??= import("#lib/shell/public-navigation-cache.js");
    const locale =
      document.cookie.match(/(?:^|; )NEXT_LOCALE=([^;]*)/)?.[1] ?? "";
    return navigationCache.then(({ cachedPublicNavigationFetch }) =>
      cachedPublicNavigationFetch(
        originalFetch,
        input,
        init,
        Date.now(),
        locale,
      ),
    );
  };
}

type AppShellData = {
  copy: LayoutCopy;
  locale: "en-us" | "zh-cn";
  resolveViewerOnClient: boolean;
  user: LayoutUserSummary;
};

interface Props {
  data: AppShellData;
  children?: import("svelte").Snippet;
}

let { data, children }: Props = $props();

let themeMode: ThemeMode = $state("system");
provideContentStatus(() => data.copy.contentStatus);
provideShellTheme({
  get mode() {
    return themeMode;
  },
  setMode: setThemeMode,
});
let sidebarOpen = $state(
  typeof document === "undefined" ||
    !document.documentElement.hasAttribute("data-initial-rail"),
);
let globalSearchOpen = $state(false);
let GlobalSearchDialog:
  | typeof import("@/features/search/components/GlobalSearchDialog.svelte").default
  | null = $state(null);
type ShellMenu = "user" | "locale" | "theme";
let activeMenu = $state<ShellMenu | null>(null);
let userMenuOpen = $derived(activeMenu === "user");
let completedNavigationGeneration = $state(0);
let localeMenuOpen = $derived(activeMenu === "locale");
let themeMenuOpen = $derived(activeMenu === "theme");
let contentScrollContainer: HTMLElement | undefined = $state();
let viewerLoading = $state(
  untrack(() => data.resolveViewerOnClient && !data.user),
);
let viewerUser = $state.raw(untrack(() => data.user));
let viewerOwnerId = $derived(viewerUser?.id);
let viewerFailed = $state(false);
const shellViewer = writable<ShellViewerState>(
  untrack(() => ({
    viewer: viewerUser,
    status: viewerLoading ? "loading" : "ready",
  })),
);
setContext(SHELL_VIEWER_CONTEXT, {
  ...shellViewer,
  retry: () => resolveClientShell("goto", true),
});
let workspaceNavigation: WorkspaceNavigationSummary | null = $state.raw(
  untrack(() => workspaceNavigationFromPageData(routePage.data, viewerOwnerId)),
);
let shellBootstrapAbortController: AbortController | null = null;
let shellBootstrapGeneration = 0;
let lastShellRead = 0;
let shellMounted = false;
let pendingSearch = $state<symbol>();
const searchErrorId = "global-search-open";
let shellResolved = $state(false);

let footerLinks = $derived(buildFooterLinks(data.copy.footer));

async function openGlobalSearch() {
  if (pendingSearch || globalSearchOpen || navigating.to) return;
  if (!GlobalSearchDialog) {
    toast.dismiss(searchErrorId);
    const token = Symbol();
    const locale = data.locale;
    const viewer = viewerOwnerId;
    const current = () =>
      pendingSearch === token &&
      data.locale === locale &&
      (!viewer || viewerOwnerId === viewer);
    pendingSearch = token;
    const failed = () => {
      if (current())
        toast.error(data.copy.globalSearch.openFailed, { id: searchErrorId });
      if (pendingSearch === token) pendingSearch = undefined;
    };
    const timeout = setTimeout(failed, 15_000);
    try {
      const component = await import(
        "@/features/search/components/GlobalSearchDialog.svelte"
      );
      if (!current()) return;
      GlobalSearchDialog = component.default;
    } catch {
      failed();
      return;
    } finally {
      clearTimeout(timeout);
      if (pendingSearch === token) pendingSearch = undefined;
    }
  }
  globalSearchOpen = true;
}

async function handleGlobalSearchKeydown(event: KeyboardEvent) {
  if (pendingSearch && event.key === "Escape") {
    pendingSearch = undefined;
    event.preventDefault();
    return;
  }
  if (
    shellPresentation(routePage.data.shellTemplate, Boolean(viewerUser)).focused
  )
    return;
  if (!isGlobalSearchShortcut(event)) return;
  event.preventDefault();
  if (routePage.route.id === "/search") {
    document.getElementById("global-search-page-input")?.focus();
    return;
  }
  await openGlobalSearch();
}

function resolveMainContentLabel(pageData: Record<string, unknown>) {
  const label = pageData.mainContentLabel;
  return typeof label === "string" && label.trim() ? label : undefined;
}

function isActiveLink(link: ShellLink) {
  return isShellLinkActive(link, routePage.url);
}

function isAncestorLink(link: ShellLink) {
  return isShellLinkAncestor(link, routePage.url);
}

function setThemeMode(nextThemeMode: ThemeMode) {
  themeMode = setStoredThemeMode(nextThemeMode);
  setThemeMenuOpen(false);
}

function menuToggle(menu: ShellMenu) {
  return (open: boolean) => {
    if (open) activeMenu = menu;
    else if (activeMenu === menu) activeMenu = null;
  };
}

const setUserMenuOpen = menuToggle("user");
const setLocaleMenuOpen = menuToggle("locale");
const setThemeMenuOpen = menuToggle("theme");

function closeMenus() {
  activeMenu = null;
}

function resetContentScroll() {
  contentScrollContainer?.scrollTo({ left: 0, top: 0 });
  document
    .querySelector<HTMLElement>("[data-detail-scroll-container]")
    ?.scrollTo({ left: 0, top: 0 });
}

function cancelShellBootstrap() {
  shellBootstrapGeneration += 1;
  shellBootstrapAbortController?.abort();
  shellBootstrapAbortController = null;
}

async function resolveClientShell(
  navigationType: ClientShellNavigationType = "mount",
  force = false,
) {
  // The destination's navigation will resolve the viewer once.
  if (detailRedirect && !force) return;
  const serverNavigation = workspaceNavigationFromPageData(
    routePage.data,
    viewerOwnerId,
  );
  if (serverNavigation) {
    workspaceNavigation = serverNavigation;
    shellResolved = true;
  }
  // Home HTML has no viewer; returning home must resolve the current session.
  if (
    !force &&
    routePage.url.pathname !== "/" &&
    !shouldRequestClientShellBootstrap({
      navigationType,
      navigationUserId: serverNavigation?.userId,
      resolveViewerOnClient: data.resolveViewerOnClient,
      shellResolved,
      viewerUserId: viewerOwnerId,
    })
  ) {
    return;
  }

  cancelShellBootstrap();
  const controller = new AbortController();
  shellBootstrapAbortController = controller;
  const generation = shellBootstrapGeneration;
  // Keep known viewers ready during refresh, including SSR-resolved anonymous users.
  if (viewerFailed) viewerLoading = true;

  try {
    const bootstrap = await getClientShellBootstrap(
      globalThis.fetch,
      controller.signal,
    );
    if (controller.signal.aborted || generation !== shellBootstrapGeneration) {
      return;
    }
    lastShellRead = Date.now();
    viewerUser = bootstrap.viewer;
    workspaceNavigation = bootstrap.navigation;
    shellResolved =
      !bootstrap.viewer || bootstrap.navigation?.userId === bootstrap.viewer.id;
    viewerLoading = false;
    viewerFailed = false;
    if (
      shouldRedirectIncompleteProfileToWelcome({
        pathname: routePage.url.pathname,
        url: new URL(routePage.url.href),
        hasUser: Boolean(viewerUser?.id),
        hasCompleteProfile: Boolean(viewerUser?.name && viewerUser.username),
      })
    ) {
      const returnTo = `${routePage.url.pathname}${routePage.url.search}${routePage.url.hash}`;
      await goto(
        `/account/welcome?callbackUrl=${encodeURIComponent(returnTo)}`,
      );
    }
  } catch {
    if (controller.signal.aborted || generation !== shellBootstrapGeneration) {
      return;
    }
    viewerFailed = !viewerUser;
    viewerLoading = false;
    if (!viewerUser) workspaceNavigation = null;
  } finally {
    if (shellBootstrapAbortController === controller) {
      shellBootstrapAbortController = null;
    }
  }
}

async function setLocale(locale: "en-us" | "zh-cn") {
  await setClientLocale({
    currentLocale: data.locale,
    locale,
    onBeforeRequest: closeMenus,
  });
}

function refreshVisibleShell() {
  if (
    shellMounted &&
    document.visibilityState === "visible" &&
    data.resolveViewerOnClient &&
    !shellBootstrapAbortController &&
    Date.now() - lastShellRead > 30_000
  ) {
    void resolveClientShell("goto", true);
  }
}

onMount(() => {
  shellMounted = true;
  document.documentElement.removeAttribute("data-initial-rail");
  void resolveClientShell();
  themeMode = loadStoredThemeMode(themeMode);
  applyShellTheme(themeMode);

  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const applySystemTheme = () => {
    if (themeMode === "system") applyShellTheme(themeMode);
  };
  systemTheme.addEventListener("change", applySystemTheme);

  return () => {
    shellMounted = false;
    pendingSearch = undefined;
    cancelShellBootstrap();
    systemTheme.removeEventListener("change", applySystemTheme);
  };
});

beforeNavigate(() => {
  pendingSearch = undefined;
});

afterNavigate(({ from, to, type, shallow }) => {
  if (shallow && type === "goto") return;
  if (!from || !to) return;
  if (!shallow) completedNavigationGeneration += 1;
  globalSearchOpen = false;
  void resolveClientShell(type);
  if (
    to.url.hash ||
    (from.url.pathname === to.url.pathname && from.url.search === to.url.search)
  ) {
    return;
  }
  resetContentScroll();
});
$effect.pre(() => {
  if (!data.resolveViewerOnClient || data.user) {
    if (viewerUser?.id !== data.user?.id) {
      cancelShellBootstrap();
      shellResolved = false;
      workspaceNavigation = null;
      globalSearchOpen = false;
      pendingSearch = undefined;
      closeMenus();
    }
    viewerUser = data.user;
    viewerLoading = false;
    viewerFailed = false;
  }
});
$effect.pre(() => {
  const snapshot: ShellViewerState = {
    viewer: viewerUser,
    status: viewerLoading ? "loading" : viewerFailed ? "error" : "ready",
  };
  untrack(() => shellViewer.set(snapshot));
});
let pageWorkspaceNavigation = $derived(
  workspaceNavigationFromPageData(routePage.data, viewerOwnerId),
);
$effect.pre(() => {
  if (pageWorkspaceNavigation) {
    workspaceNavigation = pageWorkspaceNavigation;
  }
});
$effect.pre(() => {
  if (
    workspaceNavigation &&
    viewerUser?.id &&
    routePage.data.userId === viewerUser.id &&
    Number.isSafeInteger(routePage.data.unreadActivityNotificationsCount) &&
    routePage.data.unreadActivityNotificationsCount >= 0 &&
    workspaceNavigation.unreadActivityNotificationsCount !==
      routePage.data.unreadActivityNotificationsCount
  ) {
    workspaceNavigation = {
      ...workspaceNavigation,
      unreadActivityNotificationsCount:
        routePage.data.unreadActivityNotificationsCount,
    };
  }
});
let profileHref = $derived(resolveProfileHref(viewerUser));
let avatarFallback = $derived(resolveAvatarFallback(viewerUser));
let navViewer = $derived(
  viewerLoading || viewerFailed
    ? null
    : viewerUser
      ? { signedIn: true, isAdmin: viewerUser.isAdmin }
      : null,
);
let navContext = $derived({
  search: routePage.url.search,
  pathname: routePage.url.pathname,
  pageData: routePage.data,
  navigation: workspaceNavigation,
});
function projectNavigation(groups: ReturnType<typeof buildShellNavGroups>) {
  return groups;
}
let scopedNavigation = $derived(
  buildNavigationScopes(data.copy, navViewer, navContext, viewerLoading),
);
let navigationScopes = $derived(scopedNavigation.scopes);
let primaryLinks = $derived(
  projectNavigation([
    {
      label: data.copy.shell.primaryNavigation,
      links: scopedNavigation.primary,
    },
  ])[0].links,
);
let navigationOwnerKey = $derived(
  JSON.stringify([
    completedNavigationGeneration,
    routePage.url.pathname,
    routePage.url.search,
    data.locale,
    viewerLoading,
    viewerFailed,
    viewerUser?.id ?? null,
    viewerUser?.isAdmin ?? false,
    null,
    null,
  ]),
);
let presentation = $derived(
  shellPresentation(routePage.data.shellTemplate, Boolean(viewerUser)),
);
let detailWorkspace = $derived(presentation.detailScroll);
const detailRedirect = $derived(
  detailWorkspace
    ? legacyDetailDestination(routePage.data.shellDetail, routePage.url)
    : null,
);
$effect(() => {
  if (detailRedirect) void goto(detailRedirect, { replace: true });
});

let focusedShell = $derived(presentation.focused);
let hideSignIn = $derived(isSignInPath(routePage.url.pathname));
let showFooter = $derived(presentation.footer === "public");
const homeHref = "/";
const homeLabel = $derived(data.copy.shell.discovery.home);
let contentTag = $derived(
  routePage.url.pathname.startsWith("/api/docs") ? "div" : "main",
);
let mainContentLabel = $derived(resolveMainContentLabel(routePage.data));
let globalSearchShortcutLabel = $derived(
  isApplePlatform()
    ? data.copy.globalSearch.shortcutMac
    : data.copy.globalSearch.shortcut,
);
</script>

<svelte:window onkeydown={handleGlobalSearchKeydown} />
<svelte:document onvisibilitychange={refreshVisibleShell} />

<a
  class="sr-only top-3 left-3 z-50 rounded-md bg-background font-medium text-foreground shadow-lg outline-none focus:fixed focus:not-sr-only focus:px-4 focus:py-2 focus-visible:ring-2 focus-visible:ring-ring"
  href="#main-content"
>
  {data.copy.shell.skipToMainContent}
</a>

{#if navigating.to}
  <RouteLoadingBar loadingLabel={data.copy.shell.loading} />
{/if}

{#snippet topbar()}
  <AppTopbar
    {closeMenus}
    copy={data.copy}
    focused={focusedShell}
    {globalSearchShortcutLabel}
    searchPending={Boolean(pendingSearch)}
    {homeHref}
    {homeLabel}
    {hideSignIn}
    locale={data.locale}
    {localeMenuOpen}
    searchPage={routePage.route.id === "/search"}
    onOpenGlobalSearch={openGlobalSearch}
    {setLocale}
    {setLocaleMenuOpen}
    {setThemeMenuOpen}
    {setThemeMode}
    {themeMenuOpen}
    {themeMode}
    signedIn={Boolean(viewerUser)}
    user={viewerUser}
    {avatarFallback}
    {profileHref}
    {userMenuOpen}
    {setUserMenuOpen}
    currentPathname={routePage.url.pathname}

    {viewerLoading}
  />
{/snippet}

{#if focusedShell}
  <div class="flex min-h-screen flex-col" data-shell="focused">
    {@render topbar()}

    <!-- svelte-ignore a11y_no_noninteractive_tabindex -- skip_link target -->
    <svelte:element
      this={contentTag}
      role={contentTag === "div" ? "region" : undefined}
      aria-label={mainContentLabel}
      bind:this={contentScrollContainer}
      class="flex min-w-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-5 lg:px-6"
      data-shell-scroll-container
      id="main-content"
      tabindex={-1}
    >
      {@render children?.()}
    </svelte:element>
  </div>
{:else}
  <Sidebar.Provider
    bind:open={sidebarOpen}
    onOpenChange={(open) =>
      saveSidebarPreferences({ ...loadSidebarPreferences(), open })}
    data-shell-detail-workspace={detailWorkspace ? "true" : undefined}
    class={cn(
      "flex flex-col lg:h-screen lg:min-h-0 lg:overflow-hidden",
      detailWorkspace ? "h-dvh min-h-0 overflow-hidden" : "min-h-screen",
    )}
  >
    <div class="flex min-h-0 w-full flex-1">
      <AppSidebar
        dockAboveFooter={showFooter}
        copy={data.copy}
        currentPathname={routePage.url.pathname}
        footerLinks={presentation.footer === "sidebar" ? footerLinks : []}
        {homeHref}
        {homeLabel}
        {isActiveLink}
        {isAncestorLink}
        scopes={navigationScopes}
        currentScope={scopedNavigation.current}
        {navigationOwnerKey}
      >
        {#snippet mobilePreferences()}
          <AppPreferencesMenu copy={data.copy} locale={data.locale} {localeMenuOpen} {setLocale} {setLocaleMenuOpen} {setThemeMenuOpen} {setThemeMode} {themeMenuOpen} {themeMode} />
        {/snippet}
      </AppSidebar>

      <svelte:element
        this={contentTag}
        role={contentTag === "div" ? "region" : undefined}
        data-slot="sidebar-inset"
        aria-label={mainContentLabel}
        id="main-content"
        tabindex="-1"
        class={cn(
          "min-w-0",
          detailWorkspace
            ? "min-h-0 overflow-hidden"
            : "lg:min-h-0 lg:overflow-hidden",
        )}
      >
        {@render topbar()}

        <!-- svelte-ignore a11y_no_noninteractive_tabindex -- the desktop content region is the keyboard_scrollable viewport -->
        <div
          bind:this={contentScrollContainer}
          aria-label={data.copy.shell.scrollRegion}
          data-shell-scroll-container
          role="region"
          tabindex="0"
          class={cn(
            "flex min-w-0 flex-1 flex-col",
            detailWorkspace
              ? "min-h-0 overflow-x-hidden overflow-y-auto lg:overflow-hidden"
              : "lg:min-h-0 lg:overflow-y-auto",
          )}
        >
          <div
            class={cn(
              "w-full flex-1",
              detailWorkspace
                ? "bg-card p-0 lg:min-h-0 lg:overflow-hidden"
                : presentation.edgeToEdge
                  ? "p-0"
                  : "page-top-inset px-4 pb-4 sm:px-5 lg:px-6",
              !showFooter && !detailWorkspace && "pb-4",
            )}
          >
            {@render children?.()}
          </div>
        </div>
      </svelte:element>
    </div>

    {#if showFooter}
      <AppFooter copy={data.copy} {footerLinks} />
    {/if}

    <MobilePrimaryNavigation
      links={primaryLinks}
      pathname={routePage.url.pathname}
      label={data.copy.shell.primaryNavigation}
    />

    {#if GlobalSearchDialog}
      <GlobalSearchDialog
        copy={data.copy.globalSearch}
        locale={data.locale}
        bind:open={globalSearchOpen}
      />
    {/if}
  </Sidebar.Provider>
{/if}

<style>
  @keyframes -global-route-loading-bar {
    0% {
      transform: translateX(-120%);
    }
    55% {
      transform: translateX(35%);
    }
    100% {
      transform: translateX(320%);
    }
  }
</style>
