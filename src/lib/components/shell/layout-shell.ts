import BookOpenTextIcon from "@lucide/svelte/icons/book-open-text";
import FileTextIcon from "@lucide/svelte/icons/file-text";
import GitForkIcon from "@lucide/svelte/icons/git-fork";
import ShieldCheckIcon from "@lucide/svelte/icons/shield-check";
import type { ShellLink } from "#lib/components/shell/types.js";

export const topbarActionClass =
  "size-11 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground";

export type ThemeMode = "system" | "light" | "dark";

type ShellUser = {
  id?: string | null;
  name?: string | null;
  username?: string | null;
} | null;

type FooterCopy = {
  usageGuide: string;
  privacy: string;
  terms: string;
};

function matchesPathRoot(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(`${root}/`);
}

export function isOnboardingPath(pathname: string) {
  return matchesPathRoot(pathname, "/account/welcome");
}

export function isSignInPath(pathname: string) {
  return (
    pathname === "/account/sign-in" || pathname.startsWith("/account/sign-in/")
  );
}

/** Border-box height of the shared four-primary navigation, before safe area. */
export const MOBILE_SHELL_TAB_BAR_HEIGHT = "4rem";

const MOBILE_TOAST_EDGE_GAP = "1rem";

export function resolveMobileToastBottomOffset(showMobileTabBar: boolean) {
  const safeArea = "env(safe-area-inset-bottom)";
  if (showMobileTabBar) {
    return `calc(${MOBILE_SHELL_TAB_BAR_HEIGHT} + ${safeArea} + ${MOBILE_TOAST_EDGE_GAP})`;
  }
  return `calc(${safeArea} + ${MOBILE_TOAST_EDGE_GAP})`;
}

export function resolveProfileHref(user: ShellUser) {
  if (user?.username) return `/community/users/${user.username}`;
  if (user?.id) return `/community/users/${user.id}`;
  return "/";
}

export function resolveAvatarFallback(user: ShellUser) {
  return user?.name?.charAt(0) ?? "U";
}

export function buildFooterLinks(copy: FooterCopy): ShellLink[] {
  return [
    { href: "/usage/mobile", icon: BookOpenTextIcon, label: copy.usageGuide },
    {
      href: "https://github.com/Life-USTC/server",
      icon: GitForkIcon,
      label: "GitHub",
      rel: "noreferrer",
      target: "_blank",
    },
    { href: "/terms", icon: FileTextIcon, label: copy.terms },
    { href: "/privacy", icon: ShieldCheckIcon, label: copy.privacy },
  ];
}

export function resolveShellTheme(mode: ThemeMode, prefersDark: boolean) {
  return mode === "dark" || (mode === "system" && prefersDark)
    ? "dark"
    : "light";
}

export function applyShellTheme(mode: ThemeMode) {
  const prefersDark =
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  document.documentElement.dataset.theme = resolveShellTheme(mode, prefersDark);
}
