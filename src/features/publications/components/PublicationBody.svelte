<script lang="ts">
import { tick } from "svelte";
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

const retrySuffix = "?retry=1";

function imagePath(image: HTMLImageElement) {
  const path = image.getAttribute("src") ?? "";
  return path.endsWith(retrySuffix) ? path.slice(0, -retrySuffix.length) : path;
}

function isRegisteredImage(image: HTMLImageElement) {
  return imageUrls.has(imagePath(image));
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

function imageOnlyLink(image: HTMLImageElement) {
  const link = image.parentElement;
  if (
    !(link instanceof HTMLAnchorElement) ||
    link.hasAttribute("download") ||
    image.currentSrc !== image.src ||
    Array.from(link.childNodes).some(
      (child) =>
        child !== image &&
        (child.nodeType !== Node.TEXT_NODE || child.textContent?.trim()),
    )
  ) {
    return null;
  }
  return link;
}

function observeImages(element: HTMLDivElement) {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const suspended = new WeakMap<HTMLAnchorElement, string>();
  function restoreLink(link: HTMLAnchorElement) {
    const href = suspended.get(link);
    if (href && !link.hasAttribute("href")) link.setAttribute("href", href);
    suspended.delete(link);
  }
  function updateLink(image: HTMLImageElement) {
    const link = imageOnlyLink(image);
    if (!link) return;
    if (image.complete && image.naturalWidth > 0) {
      if (suspended.get(link) === imagePath(image)) restoreLink(link);
      return;
    }
    const href = link.getAttribute("href");
    if (href !== imagePath(image) || !isFailedImage(image)) return;
    const focused = document.activeElement === link;
    suspended.set(link, href);
    link.removeAttribute("href");
    if (focused) {
      void tick().then(() => {
        if (
          !controller.signal.aborted &&
          (document.activeElement === link ||
            document.activeElement === document.body)
        ) {
          retryButton?.focus({ preventScroll: true });
        }
      });
    }
  }
  function onImageEvent({ target, type }: Event) {
    if (!(target instanceof HTMLImageElement) || !isRegisteredImage(target))
      return;
    updateLink(target);
    if (pending.delete(target) || type === "error") updateStatus(element);
  }
  element.addEventListener("load", onImageEvent, options);
  element.addEventListener("error", onImageEvent, options);
  // Images in the server-rendered article may have failed before hydration.
  queueMicrotask(() => {
    if (controller.signal.aborted) return;
    for (const image of element.querySelectorAll("img")) {
      if (isRegisteredImage(image)) updateLink(image);
    }
    updateStatus(element);
  });
  return () => {
    controller.abort();
    for (const link of element.querySelectorAll<HTMLAnchorElement>(
      "a:not([href])",
    )) {
      restoreLink(link);
    }
    pending.clear();
  };
}

function isPhotoGrid(table: HTMLTableElement) {
  return (
    table.rows.length > 0 &&
    Array.from(table.rows).every(
      (row) =>
        row.cells.length === 2 &&
        Array.from(row.cells).every(
          (cell) =>
            cell.tagName === "TD" &&
            cell.colSpan === 1 &&
            cell.rowSpan === 1 &&
            cell.children.length === 1 &&
            cell.firstElementChild?.matches(
              "a.publication-zoom, span.publication-rendition",
            ),
        ),
    )
  );
}

function observeTables(element: HTMLDivElement) {
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target.scrollWidth > target.clientWidth)
        target.setAttribute("tabindex", "0");
      else target.removeAttribute("tabindex");
    }
  });
  for (const container of element.querySelectorAll(".publication-table")) {
    const table = container.querySelector("table");
    if (table && isPhotoGrid(table)) {
      table.classList.add("publication-photos");
      if (!table.textContent?.trim())
        table.classList.add("publication-photos-plain");
    }
    observer.observe(container);
  }
  return () => observer.disconnect();
}

function retryImages() {
  if (retrying) return;
  for (const image of body.querySelectorAll("img")) {
    if (!isFailedImage(image)) continue;
    // A deliberate retry should reach the source even shortly after a 404.
    // Keep the surrounding anchor and the same registered image identity.
    const replacement = image.cloneNode(false) as HTMLImageElement;
    replacement.setAttribute("src", imagePath(image) + retrySuffix);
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
  <div bind:this={body} {@attach imageUrls.size > 0 ? observeImages : null} {@attach html.includes("<table") ? observeTables : null} tabindex="-1" class="outline-none">
    <RenderedMarkdown class="publication-body min-w-0 text-base [--paragraph-indent:0]" {html} {emptyLabel} />
  </div>
</div>

<style>
  :global(.publication-body) {
    :global(mark.publication-highlight) {
      --marker: #ffe36b;
      background: linear-gradient(transparent 13%, var(--marker) 13% 92%, transparent 92%);
      border-radius: 0.14em;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
      color: inherit;
      padding-inline: 0;
    }

    :global(mark.publication-highlight:where([data-theme="dark"] *)) {
      --marker: #6d5519;
    }

    :global(p.publication-alignment-wrap) {
      line-break: anywhere;
    }

    :global(.publication-alignment-wrap :where(a, code, ins, kbd, samp, u, .katex)) {
      line-break: auto;
    }

    :global(.publication-table) {
      --edge: color-mix(in srgb, var(--color-foreground) 14%, transparent);
      max-width: 100%;
      overflow-x: auto;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background:
        linear-gradient(to right, var(--color-background) 50%, transparent) left / 2rem 100% local no-repeat,
        linear-gradient(to left, var(--color-background) 50%, transparent) right / 2rem 100% local no-repeat,
        linear-gradient(to right, var(--edge), transparent) left / 0.75rem 100% scroll no-repeat,
        linear-gradient(to left, var(--edge), transparent) right / 0.75rem 100% scroll no-repeat;
      scrollbar-width: thin;
      scrollbar-color: var(--color-border) transparent;
    }

    :global(.publication-table:focus-visible) {
      outline: 2px solid var(--color-ring);
      outline-offset: 2px;
    }

    :global(.publication-table-compact) {
      --publication-cell-min-width: 0px;
      --publication-cell-inline-padding: 0.375rem;
    }

    :global(.publication-table-short-matrix) {
      --publication-cell-min-width: 4.75em;
      --publication-cell-inline-padding: 0.3125rem;
    }

    :global(.publication-table-merged-form) {
      --publication-cell-min-width: clamp(4.25em, 20vw, 4.9em);
      --publication-cell-inline-padding: 0.375rem;
    }

    :global(.publication-table-merged-form > table td:empty) {
      --publication-cell-min-width: 2em;
    }

    :global(.publication-table-merged-form > table :is(th, td)) {
      padding-block: 0.375rem;
    }

    :global(.publication-table-outline [data-publication-table-indent="outer"]) {
      --publication-indent-width: 2rem;
      --publication-indent-padding: 0.25rem;
      width: var(--publication-indent-width);
    }

    :global(.publication-table-outline [data-publication-table-indent="inner"]) {
      --publication-indent-width: 1rem;
      --publication-indent-padding: 0.125rem;
      width: var(--publication-indent-width);
    }

    :global(.publication-table-grouped-roster tbody td[rowspan]) {
      vertical-align: top;
    }

    @media (width < 48rem) {
      :global(.publication-table-grouped-roster [data-publication-short-column]) {
        --publication-cell-min-width: 4em;
        --publication-cell-inline-padding: 0.375rem;
      }
    }

    :global(.publication-table-short-matrix tr > :first-child),
    :global(.publication-table-short-matrix tr:first-child > *) {
      white-space: nowrap;
    }

    :global(.publication-table table:has(.publication-table-url-cell > a[href^="http" i]:not([download]))) {
      --publication-cell-min-width: 6em;
      --publication-cell-inline-padding: 0.625rem;
    }

    :global(.publication-table-url-cell > a[href^="http" i]:not([download])) {
      overflow-wrap: anywhere;
    }

    :global(.publication-table table) {
      display: table;
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 0.9375rem;
      line-height: 1.6;
      font-variant-numeric: tabular-nums;
    }

    :global(.publication-table :is(th, td)) {
      min-width: var(--publication-indent-width, var(--publication-cell-min-width, 6.5em));
      border: 0;
      border-block-end: 1px solid var(--color-border);
      border-inline-end: 1px solid var(--color-border);
      padding: 0.625rem var(--publication-indent-padding, var(--publication-cell-inline-padding, 0.875rem));
      vertical-align: middle;
      overflow-wrap: break-word;
      text-wrap: pretty;
    }

    :global(.publication-table table:has(tr > :nth-child(4)) :is(th, td)) {
      min-width: var(--publication-indent-width, var(--publication-cell-min-width, 8.75em));
    }

    @media (width < 48rem) {
      :global(.publication-table-text-columns),
      :global(.publication-table-short-labels) {
        --publication-cell-min-width: 0px;
        --publication-cell-inline-padding: 0.375rem;
      }

      :global(.publication-table-text-columns > table) {
        min-inline-size: 32rem;
        table-layout: fixed;
      }

      :global(.publication-table-text-columns > table :is(th, td)) {
        width: var(--publication-text-column-width, auto);
        overflow-wrap: anywhere;
      }

      :global(.publication-table-short-labels > table) {
        table-layout: fixed;
      }

      :global(.publication-table-short-labels > table :is(th, td)) {
        vertical-align: top;
        overflow-wrap: anywhere;
      }

      :global(.publication-table-short-labels > table tr > :first-child) {
        width: 6.125rem;
      }
    }

    /* Keep the group label visible when a long URL shares a narrow table. */
    :global(.publication-table table:has(td[rowspan]):not(:has(tr > :nth-child(4))) :is(th, td)) {
      min-width: var(--publication-indent-width, 3.25em);
      padding-inline: var(--publication-indent-padding, 0.625rem);
      overflow-wrap: anywhere;
    }

    :global(.publication-table table:has(td[rowspan]):not(:has(tr > :nth-child(4))) td[rowspan]:not([rowspan="2"], [rowspan="3"])) {
      min-width: var(--publication-indent-width, min(5.5em, 24vw));
      vertical-align: top;
    }

    /* Let long citations and URLs wrap inside a full-width profile row. */
    :global(.publication-table table:has(td[colspan]:only-child):not(:has(tr > :nth-child(4))) :is(th, td)) {
      min-width: var(--publication-indent-width, min(6.5em, 28vw));
      overflow-wrap: anywhere;
    }

    :global(.publication-table :is(th, td):last-child) {
      border-inline-end: 0;
    }

    :global(.publication-table tbody tr:last-child td) {
      border-block-end: 0;
    }

    :global(.publication-table td[rowspan]) {
      background-color: color-mix(in srgb, var(--color-muted) 45%, transparent);
    }

    :global(.publication-table tbody tr:hover) {
      background-color: color-mix(in srgb, var(--color-muted) 40%, transparent);
    }

    :global(.publication-table .publication-zoom) {
      display: block;
      width: fit-content;
      max-width: 100%;
      border-radius: var(--radius-md);
      cursor: zoom-in;
    }

    :global(.publication-table .publication-zoom:focus-visible) {
      outline: 2px solid var(--color-ring);
      outline-offset: 2px;
    }

    :global(.publication-rendition > .publication-zoom) {
      float: inline-end;
      display: grid;
      place-items: center;
      width: 1.625rem;
      height: 1.625rem;
      margin-inline-start: 0.25rem;
      background: var(--color-muted);
      color: var(--color-foreground);
      text-decoration: none;
    }

    :global(.publication-rendition > .publication-zoom::before) {
      content: "⤢";
      font-size: 1.25rem;
      line-height: 1;
    }

    :global(.publication-photos) {
      table-layout: fixed;
    }

    :global(.publication-photos td) {
      min-width: 0;
      padding: clamp(0.5rem, 1.5vw, 1rem);
      vertical-align: top;
      overflow-wrap: anywhere;
      font-size: 0.875rem;
      line-height: 1.9;
    }

    :global(.publication-photos td > .publication-zoom) {
      width: 100%;
    }

    :global(.publication-photos img) {
      width: 100%;
      aspect-ratio: 3 / 2;
      object-fit: contain;
      background: var(--color-muted);
      margin-block-end: 0.5rem;
    }

    :global(.publication-photos-plain img) {
      max-width: 22rem;
      aspect-ratio: 4 / 3;
      margin: 0 auto;
    }

    :global(.publication-table table:has(.publication-file):not(:has(tr > :nth-child(4))) :is(th, td)) {
      min-width: 4.25em;
      padding-inline: 0.625rem;
    }

    :global(.publication-cover-download:focus-visible),
    :global(.publication-file:focus-visible) {
      outline: 2px solid var(--color-ring);
      outline-offset: 2px;
    }

    :global(.publication-file:not(.publication-file-pair):has(+ a[download])),
    :global(.publication-file:not(.publication-file-pair) + a[download]) {
      display: inline-block;
      max-width: 100%;
      overflow-wrap: anywhere;
    }

    :global(.publication-file:not(.publication-file-pair):has(+ a[download])) {
      margin-inline-end: 0.75em;
    }

    :global(.publication-file-pair:has(> img) + a[download]) {
      margin-inline-start: 1.45rem;
    }

    :global(.publication-file-pair),
    :global(p > a[download]:first-child:has(+ br + .publication-file)),
    :global(p > a[download]:first-child:has(+ br + img[alt=""] + a[download])) {
      display: block;
      margin-block-end: 0.5rem;
    }

    :global(.publication-file-pair) {
      width: fit-content;
    }

    :global(.publication-cover-download),
    :global(.publication-file-pair:not(:has(> img))),
    :global(.publication-file-pair:not(:has(> img)) + a[download]) {
      display: block;
      width: fit-content;
      max-width: 100%;
      font-size: 0.9375rem;
      overflow-wrap: anywhere;
      text-wrap: balance;
    }

    :global(.publication-cover-download > img) {
      margin-block-end: 0.5rem;
      border: 0;
    }

    :global(.publication-file > img),
    :global(img[alt=""]:has(+ a[download])) {
      display: inline-block;
      margin-inline-end: 0.375rem;
      vertical-align: middle;
      border: 0;
      border-radius: 0;
    }
  }
</style>
