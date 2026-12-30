import { onDestroy, tick, untrack } from "svelte";
import { preloadInBackground } from "@/lib/metrics/browser-activity";
import { goto, preloadData, snapshot } from "$app/navigation";
import { navigating, page as routePage } from "$app/state";

export type EndlessScrollLabels = {
  loading: string;
  loadMore: string;
  retry: string;
  failed: string;
};

export type EndlessScrollState = {
  readonly loading: boolean;
  readonly error: boolean;
  readonly hasMore: boolean;
  readonly nextHref: string;
  loadMore: (activity?: "background" | "interactive") => Promise<void>;
};

export type ListPageBoundary = { page: number } & (
  | { totalPages: number }
  | { hasNextPage: boolean }
);
type Slice<T> = { items: T[] } & ListPageBoundary;

function hasNext(page: ListPageBoundary) {
  return "hasNextPage" in page ? page.hasNextPage : page.page < page.totalPages;
}

function viewerIdentity(data: typeof routePage.data) {
  return JSON.stringify([
    data.locale,
    data.directoryOwner ??
      data.user?.id ??
      data.userId ??
      data.navStats?.user?.id,
  ]);
}

function scrollContainers() {
  return [
    document.documentElement,
    ...document.querySelectorAll<HTMLElement>(
      "[data-shell-scroll-container], [data-detail-scroll-container]",
    ),
  ];
}

/** Reuse the route's read boundary; never substitute a differently filtered API. */
export function createEndlessList<Data, Row>(options: {
  source: () => Data;
  select: (data: Data) => Slice<Row>;
  key: (row: Row) => string | number;
  pageHref: (page: number) => string;
}) {
  function session(source: Data, identity: string) {
    const initial = options.select(source);
    let value = $state.raw({
      items: initial.items,
      page: initial.page,
      hasNextPage: hasNext(initial),
      loading: false,
      error: false,
    });
    return {
      identity,
      get value() {
        return value;
      },
      set value(next) {
        value = next;
      },
    };
  }

  const current = $derived.by(() => {
    const data = routePage.data;
    const identity = JSON.stringify([
      routePage.url.pathname + routePage.url.search,
      viewerIdentity(data),
    ]);
    return session(options.source(), identity);
  });
  let disposed = false;
  onDestroy(() => {
    disposed = true;
  });

  snapshot({
    id: `endless:${untrack(() => routePage.route.id)}`,
    capture: () => ({
      identity: current.identity,
      ...current.value,
      // SvelteKit persists snapshots to session storage. Only restore private
      // pages by fetching them again, so a removed bookmark cannot reappear.
      items: routePage.data.directoryOwner ? null : current.value.items,
      loading: false,
      error: false,
      scroll: scrollContainers().map((element) => ({
        left: element.scrollLeft,
        top: element.scrollTop,
      })),
    }),
    restore: async (saved) => {
      if (
        navigating.type === "popstate" &&
        saved.identity === current.identity
      ) {
        const target = current;
        const { scroll, ...value } = saved;
        if (value.items) {
          target.value = {
            ...value,
            items: value.items,
            loading: false,
            error: false,
          };
        } else {
          while (
            target === current &&
            !disposed &&
            target.value.page < value.page &&
            target.value.hasNextPage
          ) {
            const before = target.value.page;
            await loadMore("background");
            if (target.value.page === before) break;
          }
        }
        // The accumulated rows must render before the scroll range is restored.
        await tick();
        if (disposed || target !== current) return;
        scrollContainers().forEach((element, index) => {
          element.scrollTo(scroll[index]);
        });
      }
    },
  });

  async function loadMore(
    activity: "background" | "interactive" = "interactive",
  ) {
    const target = current;
    const state = target.value;
    if (disposed || state.loading || !state.hasNextPage) return;
    target.value = { ...state, loading: true, error: false };
    const nextPage = state.page + 1;
    try {
      const href = options.pageHref(nextPage);
      const result =
        activity === "background"
          ? await preloadInBackground(href, () => preloadData(href))
          : await preloadData(href);
      if (disposed || target !== current) return;
      if (result.type === "redirect") {
        await goto(result.location, {
          replace: true,
          reset: false,
          refreshAll: true,
        });
        return;
      }
      if (result.type !== "loaded" || result.status !== 200)
        throw new Error("Page unavailable");
      if (viewerIdentity(result.data) !== viewerIdentity(routePage.data)) {
        await goto(routePage.url.href, {
          replace: true,
          reset: false,
          refreshAll: true,
        });
        return;
      }
      const next = options.select(result.data as Data);
      if (next.page !== nextPage) throw new Error("Unexpected page");
      const seen = new Set(target.value.items.map(options.key));
      const added = next.items.filter((item) => {
        const key = options.key(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      target.value = {
        items: [...target.value.items, ...added],
        page: next.page,
        hasNextPage: next.items.length > 0 && hasNext(next),
        loading: false,
        error: false,
      };
    } catch {
      if (!disposed && target === current) {
        target.value = { ...target.value, loading: false, error: true };
      }
    }
  }

  const items = $derived(current.value.items);

  return {
    get items() {
      return items;
    },
    get loading() {
      return current.value.loading;
    },
    get error() {
      return current.value.error;
    },
    get hasMore() {
      return current.value.hasNextPage;
    },
    get nextHref() {
      return options.pageHref(current.value.page + 1);
    },
    loadMore,
    updateItem(updated: Row) {
      current.value = {
        ...current.value,
        items: current.value.items.map((item) =>
          options.key(item) === options.key(updated) ? updated : item,
        ),
      };
    },
  };
}
