import { semanticSectionCompatibilityHref } from "@/lib/navigation/semantic-section-redirect";

export const SETTINGS_TABS = [
  "profile",
  "preferences",
  "accounts",
  "security",
  "authorizations",
  "danger",
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

const settingsTabSet = new Set<string>(SETTINGS_TABS);

export function isSettingsTab(
  value: string | null | undefined,
): value is SettingsTab {
  return Boolean(value && settingsTabSet.has(value));
}

function resolveLegacySettingsTab(value: string | null) {
  if (value === "appearance" || value === "language") {
    return "preferences";
  }
  if (value === "content") {
    return "profile";
  }
  return isSettingsTab(value) ? value : null;
}

export function settingsTabCompatibilityRedirectHref(url: URL, method = "GET") {
  return semanticSectionCompatibilityHref({
    basePath: "/account/settings",
    defaultSection: "profile",
    method,
    resolveSection: resolveLegacySettingsTab,
    url,
  });
}
