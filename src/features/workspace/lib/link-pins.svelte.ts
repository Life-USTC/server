import type { CatalogLinkPreferences } from "@/features/catalog-links/lib/catalog-links";
import { apiFetch } from "@/lib/api/client";
import { sessionChanged, viewerHeaders } from "@/lib/api/expected-viewer";
import type { WorkspaceOverviewLinkItem } from "./workspace-controller-types";

export class LinkPins {
  constructor(
    private readonly owner: string,
    private readonly preferences?: CatalogLinkPreferences,
  ) {
    if (preferences) this.#confirmed = new Set(preferences.pinnedSlugs);
  }

  stale = $state(false);
  pending = $state<string | null>(null);
  failed = $state<string | null>(null);
  #confirmed = $state.raw<Set<string>>();

  apply(links: WorkspaceOverviewLinkItem[]) {
    const confirmed = this.#confirmed;
    if (!confirmed) return links;
    return links.map((link) => ({
      ...link,
      isPinned: confirmed.has(link.slug),
      clickCount: this.preferences?.clickStats[link.slug] ?? link.clickCount,
    }));
  }

  async submit(link: WorkspaceOverviewLinkItem, body: FormData) {
    if (this.pending || this.stale) return;
    this.pending = link.slug;
    this.failed = null;
    try {
      const response = await apiFetch("/api/workspace/link-pins", {
        method: "POST",
        body,
        headers: { accept: "application/json", ...viewerHeaders(this.owner) },
        signal: AbortSignal.timeout(15_000),
      });
      if (sessionChanged(response)) {
        this.failed = link.slug;
        this.stale = true;
        return;
      }
      if (!response.ok) throw new Error("Pin update failed");
      const { error, pinnedSlugs } = await response.json();
      if (
        error ||
        !Array.isArray(pinnedSlugs) ||
        !pinnedSlugs.every((slug) => typeof slug === "string") ||
        pinnedSlugs.includes(link.slug) === link.isPinned
      ) {
        throw new Error("Invalid pin response");
      }
      // A fifth pin displaces the oldest one. Apply the whole confirmed set.
      this.#confirmed = new Set(pinnedSlugs);
    } catch {
      this.failed = link.slug;
    } finally {
      this.pending = null;
    }
  }
}
