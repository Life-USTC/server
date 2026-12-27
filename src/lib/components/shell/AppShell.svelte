<script lang="ts">
import { onMount, setContext, tick, untrack } from "svelte";
import { writable } from "svelte/store";
import { shouldRedirectIncompleteProfileToWelcome } from "#lib/auth/auth-routing.js";
import {
  isApplePlatform,
  isGlobalSearchShortcut,
} from "#lib/browser/page-search-shortcut.js";
import AnalyticsChoice from "#lib/components/shell/AnalyticsChoice.svelte";
import AppSidebar from "#lib/components/shell/AppSidebar.svelte";
import AppTopbar from "#lib/components/shell/AppTopbar.svelte";
import {
  loadStoredThemeMode,
  provideContentStatus,
  provideShellCopy,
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
import type { ClientActivity } from "#lib/metrics/activity-header.js";
import { browserActivityInit } from "#lib/metrics/browser-activity.js";
import { provideWebAnalytics } from "#lib/metrics/google-analytics.js";
import { trackForegroundVisit } from "#lib/metrics/web-visit.js";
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
import {
  createSavedControls,
  provideSavedControls,
} from "@/features/saved-items/lib/saved-controls";
import GlobalSearchDialog from "@/features/search/components/GlobalSearchDialog.svelte";
import { isDirectoryPath } from "@/lib/navigation/directory";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { afterNavigate, goto, snapshot } from "$app/navigation";
import { navigating, page as routePage } from "$app/state";
import { legacyDetailDestination } from "./detail-navigation";
import LocalNavigation from "./LocalNavigation.svelte";
import MobilePrimaryNavigation from "./MobilePrimaryNavigation.svelte";
import { isShellLinkActive, isShellLinkAncestor } from "./navigation";
import { buildSidebarNavigation } from "./navigation-scopes";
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
    const options = browserActivityInit(input, init);
    const raw = input instanceof Request ? input.url : String(input);
    if (!raw.includes("__data.json") && !raw.includes("/sign-out")) {
      return originalFetch(input, options);
    }
    navigationCache ??= import("#lib/shell/public-navigation-cache.js");
    const locale =
      document.cookie.match(/(?:^|; )NEXT_LOCALE=([^;]*)/)?.[1] ?? "";
    return navigationCache.then(({ cachedPublicNavigationFetch }) =>
      cachedPublicNavigationFetch(
        originalFetch,
        input,
        options,
        Date.now(),
        locale,
      ),
    );
  };
}

type AppShellData = {
  copy: LayoutCopy;
  googleAnalyticsMeasurementId?: string;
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
provideShellCopy(() => data.copy);
provideSavedControls(
  createSavedControls(() => resolveClientShell("goto", true)),
);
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
let accountMenuOpen = $state(false);
let contentScrollContainer: HTMLElement | undefined = $state();
let viewerLoading = $state(
  untrack(() => data.resolveViewerOnClient && !data.user),
);
let viewerUser = $state.raw(untrack(() => data.user));
let viewerOwnerId = $derived(viewerUser?.id);
let viewerReadFailed = $state(false);
let viewerFailed = $derived(viewerReadFailed && !viewerUser);
const shellViewer = writable<ShellViewerState>(
  untrack(() => ({
    viewer: viewerUser,
    status: viewerLoading ? "loading" : "ready",
  })),
);
provideWebAnalytics({});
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
let lastInteractiveShell: { viewerId: string; day: string } | undefined;
let shellMounted = false;
let shellResolved = $state(false);

// Shared HTML has no viewer. Read the shell only when the interval ends so
// resolving the viewer or navigating between eligible pages keeps one timer.
const visitEligible = $derived(
  routePage.status === 200 &&
    /^\/(?:$|(?:campus|catalog|community|news|search|workspace)(?:\/|$))/.test(
      routePage.route.id ?? "",
    ) &&
    !routePage.url.searchParams.has("code") &&
    !routePage.url.searchParams.has("state"),
);
$effect(() => {
  if (!visitEligible) return;
  return trackForegroundVisit(() => {
    if (viewerLoading || viewerReadFailed || shellBootstrapAbortController)
      return "unknown";
    return viewerUser ? "authenticated" : "anonymous";
  });
});

let footerLinks = $derived(buildFooterLinks(data.copy.footer));

function openGlobalSearch() {
  if (!navigating.to) globalSearchOpen = true;
}

function handleGlobalSearchKeydown(event: KeyboardEvent) {
  if (focusedShell) return;
  if (!isGlobalSearchShortcut(event)) return;
  event.preventDefault();
  if (routePage.route.id === "/search") {
    document.getElementById("global-search-page-input")?.focus();
    return;
  }
  openGlobalSearch();
}

function resolveMainContentLabel(pageData: Record<string, unknown>) {
  const label = pageData.mainContentLabel;
  return typeof label === "string" && label.trim() ? label : undefined;
}

function isActiveLink(link: ShellLink) {
  return isShellLinkActive(link, routePage.url);
}

function isAncestorLink(link: ShellLink) {
  if (
    (link.id === "news" || link.id === "notices") &&
    routePage.url.pathname.startsWith("/news/")
  ) {
    return navigation.breadcrumbs[1]?.id === link.id;
  }
  return isShellLinkAncestor(link, routePage.url);
}

function setThemeMode(nextThemeMode: ThemeMode) {
  themeMode = setStoredThemeMode(nextThemeMode);
}

function setAccountMenuOpen(open: boolean) {
  accountMenuOpen = open;
}

function closeMenus() {
  setAccountMenuOpen(false);
}

// History restores the URL. Only the shell's inner scroll offset needs a snapshot.
snapshot({
  id: "directory-position",
  capture: () => ({
    top: isDirectoryPath(routePage.url.pathname)
      ? contentScrollContainer?.scrollTop
      : undefined,
  }),
  restore: async ({ top }) => {
    if (top === undefined) return;
    await tick();
    contentScrollContainer?.scrollTo({ top });
  },
});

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
  activity: ClientActivity = "background",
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
  const day =
    activity === "interactive"
      ? shanghaiDayjs().format("YYYY-MM-DD")
      : undefined;
  // Reuse the authentication read on a cached in-app navigation at the start
  // of a new day. A signed-in server-rendered entry is already observable.
  const newInteractiveDay =
    day &&
    navigationType !== "mount" &&
    data.resolveViewerOnClient &&
    viewerOwnerId &&
    (lastInteractiveShell?.viewerId !== viewerOwnerId ||
      lastInteractiveShell?.day !== day);
  // Home HTML has no viewer; returning home must resolve the current session.
  if (
    !force &&
    !newInteractiveDay &&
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
      activity,
    );
    if (controller.signal.aborted || generation !== shellBootstrapGeneration) {
      return;
    }
    lastShellRead = Date.now();
    if (
      routePage.data.directoryOwner &&
      routePage.data.directoryOwner !== bootstrap.viewer?.id
    ) {
      // Do not apply a new account to HTML, actions or rows from another session.
      viewerLoading = true;
      viewerUser = null;
      window.location.reload();
      return;
    }
    if (viewerUser?.id !== bootstrap.viewer?.id) closeMenus();
    viewerUser = bootstrap.viewer;
    if (day && bootstrap.viewer) {
      lastInteractiveShell = { viewerId: bootstrap.viewer.id, day };
    }
    workspaceNavigation = bootstrap.navigation;
    shellResolved =
      !bootstrap.viewer || bootstrap.navigation?.userId === bootstrap.viewer.id;
    viewerLoading = false;
    viewerReadFailed = false;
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
    viewerReadFailed = true;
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
    !shellBootstrapAbortController &&
    (routePage.data.directoryOwner ||
      (data.resolveViewerOnClient && Date.now() - lastShellRead > 30_000))
  ) {
    void resolveClientShell("goto", true);
  }
}

function visibleNavigationActivity(): ClientActivity {
  return visitEligible && document.visibilityState === "visible"
    ? "interactive"
    : "background";
}

onMount(() => {
  shellMounted = true;
  document.documentElement.removeAttribute("data-initial-rail");
  void resolveClientShell("mount", false, visibleNavigationActivity());
  themeMode = loadStoredThemeMode(themeMode);
  applyShellTheme(themeMode);

  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const applySystemTheme = () => {
    if (themeMode === "system") applyShellTheme(themeMode);
  };
  systemTheme.addEventListener("change", applySystemTheme);

  return () => {
    shellMounted = false;
    cancelShellBootstrap();
    systemTheme.removeEventListener("change", applySystemTheme);
  };
});

afterNavigate(({ from, to, type, shallow }) => {
  if (shallow && type === "goto") return;
  if (!from || !to) return;
  globalSearchOpen = false;
  const changedPage =
    from.url.pathname !== to.url.pathname || from.url.search !== to.url.search;
  void resolveClientShell(
    type,
    false,
    changedPage && !shallow ? visibleNavigationActivity() : "background",
  );
  if (type === "popstate" || to.url.hash || !changedPage) {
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
      closeMenus();
    }
    viewerUser = data.user;
    viewerLoading = false;
    viewerReadFailed = false;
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
const inboxUnreadFromPage = $derived(
  viewerOwnerId &&
    routePage.data.userId === viewerOwnerId &&
    Number.isSafeInteger(routePage.data.unreadActivityNotificationsCount) &&
    routePage.data.unreadActivityNotificationsCount >= 0
    ? routePage.data.unreadActivityNotificationsCount
    : undefined,
);
const unreadNoticeCount = $derived(
  inboxUnreadFromPage ??
    (workspaceNavigation?.userId === viewerOwnerId
      ? workspaceNavigation?.unreadActivityNotificationsCount
      : undefined),
);
$effect.pre(() => {
  if (
    inboxUnreadFromPage != null &&
    workspaceNavigation &&
    workspaceNavigation.userId === viewerOwnerId &&
    workspaceNavigation.unreadActivityNotificationsCount !== inboxUnreadFromPage
  ) {
    workspaceNavigation = {
      ...workspaceNavigation,
      unreadActivityNotificationsCount: inboxUnreadFromPage,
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
const navigation = $derived(
  buildSidebarNavigation(data.copy, navViewer, navContext, viewerLoading),
);
const primaryLinks = $derived(navigation.primary);
let presentation = $derived(
  shellPresentation(
    routePage.error?.catalogSearch ? "standard" : routePage.data.shellTemplate,
  ),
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
    breadcrumbs={navigation.breadcrumbs}
    peers={navigation.peers}
    copy={data.copy}
    focused={focusedShell}
    {globalSearchShortcutLabel}
    {homeHref}
    {homeLabel}
    {hideSignIn}
    locale={data.locale}
    searchPage={routePage.route.id === "/search"}
    onOpenGlobalSearch={openGlobalSearch}
    {setLocale}
    {setThemeMode}
    {themeMode}
    user={viewerUser}
    {unreadNoticeCount}
    {avatarFallback}
    {profileHref}
    {accountMenuOpen}
    {setAccountMenuOpen}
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
        copy={data.copy}
        currentPathname={routePage.url.pathname}
        {footerLinks}
        {homeHref}
        {isActiveLink}
        {isAncestorLink}
        groups={navigation.sidebar}
      />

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
        {#if navigation.local.length > 0}
          <div class="shrink-0 px-4 sm:px-5 lg:px-6">
            <LocalNavigation links={navigation.local} label={navigation.breadcrumbs[1].label} />
          </div>
        {/if}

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
          {#if data.googleAnalyticsMeasurementId}
            <AnalyticsChoice
              measurementId={data.googleAnalyticsMeasurementId}
              copy={data.copy.analytics}
            />
          {/if}
          <div
            class={cn(
              "w-full flex-1",
              detailWorkspace
                ? "bg-card p-0 lg:min-h-0 lg:overflow-hidden"
                : presentation.edgeToEdge
                  ? "p-0"
                  : "page-top-inset px-4 pb-4 sm:px-5 lg:px-6",
            )}
          >
            {#if !routePage.data.directoryOwner || routePage.data.directoryOwner === viewerOwnerId}
              {@render children?.()}
            {/if}
          </div>
        </div>
      </svelte:element>
    </div>

    <MobilePrimaryNavigation
      activeArea={navigation.activeArea}
      links={primaryLinks}
      pathname={routePage.url.pathname}
      label={data.copy.shell.primaryNavigation}
    />

    <GlobalSearchDialog
      copy={data.copy.globalSearch}
      locale={data.locale}
      bind:open={globalSearchOpen}
    />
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
