<script lang="ts">
import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
import { tick } from "svelte";
import { publicationReturnHref } from "@/features/publications/lib/publication-page-navigation";
import { directoryLists, hasPersonalList } from "@/lib/navigation/directory";
import { formatMessage } from "@/shared/lib/format-message";
import { afterNavigate, snapshot } from "$app/navigation";
import { page } from "$app/state";
import { getShellCopy } from "./app-shell-actions";

let {
  viewerId,
  scrollContainer,
}: { viewerId?: string; scrollContainer?: HTMLElement } = $props();
const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const record =
  /^\/(?:catalog\/(?:courses|teachers|sections|rooms|young-events|young-organizers)|news)\/[^/]+/;
const historyList = /^\/catalog\/(?:courses|teachers)\/[^/]+\/sections$/;
function directory(url: Pick<URL, "pathname">) {
  return (
    Object.hasOwn(directoryLists, url.pathname) ||
    historyList.test(url.pathname) ||
    url.pathname === "/catalog/young-events/calendar"
  );
}
function detail(url: Pick<URL, "pathname">) {
  if (
    url.pathname === "/news/sources" ||
    url.pathname === "/catalog/young-events/calendar"
  )
    return;
  return record.exec(url.pathname)?.[0];
}

type Origin = {
  href: string;
  destination: string;
  owner?: string;
  immediate: boolean;
};
let previous = $state.raw<Origin | undefined>();
const href = $derived.by(() => {
  if (
    previous &&
    (!previous.owner || previous.owner === viewerId) &&
    previous.destination === detail(page.url)
  )
    return previous.href;
  if (
    page.url.pathname.startsWith("/news/") &&
    page.url.searchParams.has("from")
  ) {
    return publicationReturnHref(page.url.searchParams.get("from"));
  }
});
const query = $derived.by(() => {
  if (!href) return;
  const params = new URL(href, page.url.origin).searchParams;
  return (
    params.get("q") ||
    params.get("search") ||
    params.get("query") ||
    params.get("room")
  );
});

// The return context lives in navigation history, never in the record's permalink.
// Only save the scroll offset for private lists. The server resolves their rows again.
snapshot({
  id: "directory-position",
  capture: () => ({
    previous: previous?.owner ? undefined : previous,
    top: directory(page.url) ? scrollContainer?.scrollTop : undefined,
  }),
  restore: async (state) => {
    previous = state.previous;
    if (state.top !== undefined) {
      await tick();
      scrollContainer?.scrollTo({ top: state.top });
    }
  },
});
afterNavigate(({ from, to, type }) => {
  if (!from || !to || type === "popstate") return;
  const destination = detail(to.url);
  if (!destination) {
    previous = undefined;
    return;
  }
  if (directory(from.url) && detail(from.url) !== destination) {
    const source = from.url;
    const privateList = hasPersonalList(source.searchParams);
    previous =
      privateList && !viewerId
        ? undefined
        : {
            href: source.pathname + source.search + source.hash,
            owner: privateList ? viewerId : undefined,
            destination,
            immediate: type === "link",
          };
  } else if (previous?.destination === destination)
    previous = { ...previous, immediate: false };
  else previous = undefined;
});
function back(event: MouseEvent) {
  if (
    !previous?.immediate ||
    href !== previous.href ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  )
    return;
  event.preventDefault();
  history.back();
}
</script>
{#if href}
  <div class="flex min-w-0 shrink-0 border-b px-4 sm:px-5 lg:px-6">
    <a class="flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium text-primary-text hover:underline sm:min-h-9" data-directory-return {href} onclick={back}>
      <ArrowLeftIcon aria-hidden="true" class="size-4 shrink-0"/>
      <span class="truncate">{query ? formatMessage(labels.backFrom,{query}) : labels.back}</span>
    </a>
  </div>
{/if}
