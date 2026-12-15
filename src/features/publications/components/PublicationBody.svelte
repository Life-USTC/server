<script lang="ts">
import { SvelteSet } from "svelte/reactivity";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  html,
  inlineImageUrls,
  emptyLabel,
  copy,
}: {
  html: string;
  inlineImageUrls: readonly string[];
  emptyLabel: string;
  copy: Pick<
    PublicationPageCopy,
    "inlineImagesFailed" | "retryImages" | "retryingImages"
  >;
} = $props();

const imageUrls = $derived(new Set(inlineImageUrls));
const pending = new SvelteSet<HTMLImageElement>();
let body: HTMLDivElement;
let retryButton = $state<HTMLElement | null>(null);
let failed = $state(false);
const retrying = $derived(pending.size > 0);

function isRegisteredImage(image: HTMLImageElement) {
  return imageUrls.has(image.getAttribute("src") ?? "");
}

function isFailedImage(image: HTMLImageElement) {
  return (
    image.complete &&
    image.naturalWidth === 0 &&
    isRegisteredImage(image) &&
    image.getClientRects().length > 0 &&
    getComputedStyle(image).visibility === "visible"
  );
}

function updateStatus(element: HTMLDivElement) {
  failed = Array.from(element.querySelectorAll("img")).some(isFailedImage);
  if (!retrying && !failed && retryButton === document.activeElement) {
    element.focus({ preventScroll: true });
  }
}

function observeImages(element: HTMLDivElement) {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  function onImageEvent({ target, type }: Event) {
    if (!(target instanceof HTMLImageElement) || !isRegisteredImage(target))
      return;
    if (pending.delete(target) || type === "error") updateStatus(element);
  }
  element.addEventListener("load", onImageEvent, options);
  element.addEventListener("error", onImageEvent, options);
  // Images in the server-rendered article may have failed before hydration.
  queueMicrotask(() => {
    if (!controller.signal.aborted) updateStatus(element);
  });
  return () => {
    controller.abort();
    pending.clear();
  };
}

function retryImages() {
  if (retrying) return;
  for (const image of body.querySelectorAll("img")) {
    if (!isFailedImage(image)) continue;
    // A new element lets the browser request the same URL without disturbing
    // the surrounding link, caption or other successfully loaded images.
    const replacement = image.cloneNode(false) as HTMLImageElement;
    replacement.loading = "eager";
    pending.add(replacement);
    image.replaceWith(replacement);
  }
  updateStatus(body);
}
</script>

<div class="min-w-0">
  <div class={failed || retrying ? "mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-muted p-3" : ""}>
    <p role="status" class="text-sm text-muted-foreground">{retrying ? copy.retryingImages : failed ? copy.inlineImagesFailed : ""}</p>
    {#if failed || retrying}
      <Button bind:ref={retryButton} variant="outline" size="sm" class="aria-disabled:opacity-50" aria-disabled={retrying} onclick={retryImages}>{copy.retryImages}</Button>
    {/if}
  </div>
  <div bind:this={body} {@attach imageUrls.size > 0 ? observeImages : null} tabindex="-1" class="outline-none">
    <RenderedMarkdown class="publication-body min-w-0 text-base [--paragraph-indent:0]" {html} {emptyLabel} />
  </div>
</div>
