import { onDestroy } from "svelte";
import { fromStore } from "svelte/store";
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import { getWebAnalytics } from "#lib/metrics/google-analytics.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import { openActivityDetail } from "@/features/activities/lib/open-detail";
import type { GlobalSearchResultItem } from "@/features/search/server/global-search-types";
import type { AppLocale } from "@/i18n/config";
import { goto } from "$app/navigation";
import {
  fetchGlobalSearch,
  GLOBAL_SEARCH_DEBOUNCE_MS,
  GLOBAL_SEARCH_DIALOG_LIMIT,
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  GLOBAL_SEARCH_PAGE_LIMIT,
} from "./global-search-client";

interface Options {
  variant: "page" | "dialog";
  locale: () => AppLocale;
  onQueryChange?: (query: string) => void;
  onNavigate?: () => void;
}

export function createGlobalSearch(options: Options) {
  const dialog = options.variant === "dialog";
  const scopeId = dialog ? "global-search-dialog" : "global-search";
  const limit = dialog ? GLOBAL_SEARCH_DIALOG_LIMIT : GLOBAL_SEARCH_PAGE_LIMIT;
  const shell = fromStore(getShellViewer());
  const analytics = getWebAnalytics();
  const ownerId = $derived(
    shell.current.status === "ready" ? shell.current.viewer?.id : undefined,
  );

  const input = $state({ text: "", element: null as HTMLInputElement | null });
  let composing = $state(false);
  let selected = $state.raw<GlobalSearchResultItem>();
  let submitted = $state.raw<{ query: string; session?: symbol }>();
  let debounce: ReturnType<typeof setTimeout>;
  onDestroy(() => clearTimeout(debounce));

  const query = $derived(input.text.trim());
  const searchable = $derived(
    !composing && query.length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  );
  const results = latestRead(
    () =>
      submitted
        ? { query: submitted.query, locale: options.locale(), ownerId }
        : null,
    async (request, signal) => {
      const { groups } = await fetchGlobalSearch(request.query, limit, {
        includeWorkspace: Boolean(request.ownerId),
        locale: request.locale,
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!Array.isArray(groups)) throw new Error("Missing search results");
      return groups;
    },
  );
  const groups = $derived(results.value ?? []);
  const items = $derived(groups.flatMap((group) => group.items));
  const active = $derived(
    selected && items.includes(selected) ? selected : undefined,
  );
  const phase = $derived.by(() => {
    if (!query) return "initial";
    if (!searchable) return "hint";
    if (results.value === undefined) return "searching";
    if (results.value === null) return "failed";
    return items.length ? "ready" : "empty";
  });

  // A viewer or locale refresh may replace the results for the same request.
  // Only count the first completed response, and never replay a previous grant.
  let reported = false;
  $effect(() => {
    const groups = results.value;
    if (!submitted || reported || groups === undefined) return;
    reported = true;
    const tracker = analytics.tracker;
    if (tracker && tracker.session === submitted.session) {
      tracker.search(options.variant, submitted.query, groups);
    }
  });

  function submit() {
    reported = false;
    submitted = { query, session: analytics.tracker?.session };
  }

  function update(
    text: string,
    source: "input" | "composition" | "navigation" | "action",
  ) {
    clearTimeout(debounce);
    input.text = text;
    composing = source === "composition";
    selected = undefined;
    // Invalidate the old list immediately, even during IME input or debounce.
    submitted = undefined;
    if (composing) return;
    if (source !== "navigation") options.onQueryChange?.(query);
    if (!searchable) return;
    if (source === "input")
      debounce = setTimeout(submit, GLOBAL_SEARCH_DEBOUNCE_MS);
    else submit();
  }

  function navigate(item: GlobalSearchResultItem) {
    if (!items.includes(item)) return;
    const tracker = analytics.tracker;
    if (tracker && submitted?.session === tracker.session) {
      tracker.search(options.variant, submitted.query, groups, item);
    }
    options.onNavigate?.();
    if (item.external) window.open(item.href, "_blank", "noopener,noreferrer");
    else if (!openActivityDetail(item.href)) void goto(item.href);
  }

  function itemId(item: GlobalSearchResultItem) {
    return `${scopeId}-item-${item.id}`;
  }

  function keydown(event: KeyboardEvent, item?: GlobalSearchResultItem) {
    if (event.isComposing || phase !== "ready") return;
    if (event.key === "Enter" && item) {
      event.preventDefault();
      navigate(item);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const index = item ? items.indexOf(item) : -1;
    const next =
      event.key === "ArrowDown"
        ? Math.min(index + 1, items.length - 1)
        : index - 1;
    selected = items[next];
    if (!selected) {
      input.element?.focus();
      return;
    }
    const option = document.getElementById(itemId(selected));
    option?.focus({ preventScroll: true });
    option?.scrollIntoView({ block: "nearest" });
  }

  return {
    dialog,
    scopeId,
    input,
    get signedIn() {
      return Boolean(ownerId);
    },
    get phase() {
      return phase;
    },
    get groups() {
      return groups;
    },
    get active() {
      return active;
    },
    get href() {
      return searchable ? `/search?q=${encodeURIComponent(query)}` : "/search";
    },
    update,
    retry() {
      if (phase !== "failed") return;
      submit();
      input.element?.focus();
    },
    select(item?: GlobalSearchResultItem) {
      selected = item;
    },
    itemId,
    keydown,
    navigate,
  };
}

export type GlobalSearch = ReturnType<typeof createGlobalSearch>;
