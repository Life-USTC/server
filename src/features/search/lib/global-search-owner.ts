import type { AppLocale } from "@/i18n/config";
import type { ShellViewerState } from "@/lib/shell/shell-viewer";
import type { GlobalSearchRequestContext } from "./global-search-controller";

export function globalSearchRequestContext(
  shell: ShellViewerState,
  locale: AppLocale,
): GlobalSearchRequestContext {
  const userId = shell.status === "ready" ? (shell.viewer?.id ?? "") : "";
  return {
    locale,
    ownerKey: `${shell.status}:${userId}`,
    includeWorkspace: Boolean(userId),
  };
}
