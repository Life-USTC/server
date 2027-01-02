<script lang="ts">
import { onMount } from "svelte";
import { afterNavigate, goto, preloadData } from "$app/navigation";
import type { ActivityDetailData } from "../lib/activity";
import {
  activityDetailEvent,
  activityDetailPath,
  openActivityDetail,
} from "../lib/open-detail";

let dialog = $state.raw<{
  layer: typeof import("./ActivityDialog.svelte").default;
  data: ActivityDetailData;
}>();
let request = 0;

function close() {
  request++;
  dialog = undefined;
}
afterNavigate(close);

async function show(href: string) {
  const token = ++request;
  try {
    const [result, component] = await Promise.all([
      preloadData(href),
      import("./ActivityDialog.svelte"),
    ]);
    if (token !== request) return;
    if (
      result.type === "loaded" &&
      result.status === 200 &&
      result.data.activity
    ) {
      dialog = {
        layer: component.default,
        data: result.data as ActivityDetailData,
      };
      return;
    }
  } catch {
    // Direct navigation also handles an interrupted preload or a new build.
  }
  if (token === request) await goto(href);
}

onMount(() => {
  function handleRequest(event: Event) {
    const href = (event as CustomEvent<string>).detail;
    if (typeof href !== "string" || !activityDetailPath(href)) return;
    event.preventDefault();
    void show(href);
  }
  function visit(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const anchor =
      event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (
      !(anchor instanceof HTMLAnchorElement) ||
      anchor.origin !== location.origin ||
      (anchor.target && anchor.target !== "_self") ||
      anchor.hasAttribute("download") ||
      anchor.hasAttribute("data-activity-page") ||
      anchor.hasAttribute("data-sveltekit-reload") ||
      anchor.search ||
      anchor.hash
    )
      return;
    if (openActivityDetail(anchor.pathname)) event.preventDefault();
  }
  window.addEventListener(activityDetailEvent, handleRequest);
  document.addEventListener("click", visit, true);
  return () => {
    window.removeEventListener(activityDetailEvent, handleRequest);
    document.removeEventListener("click", visit, true);
  };
});
</script>

{#if dialog}
  {#key dialog.data.activity.activityId}
    <dialog.layer data={dialog.data} onClose={close} />
  {/key}
{/if}
