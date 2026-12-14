<script lang="ts">
import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
import ZoomInIcon from "@lucide/svelte/icons/zoom-in";
import ZoomOutIcon from "@lucide/svelte/icons/zoom-out";
import { tick } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import { formatRoomMapCopy, type RoomMapCopy } from "../lib/room-map-types";

let {
  open = $bindable(false),
  code,
  copy,
  imageUrl,
  finalFocus,
}: {
  open: boolean;
  code: string;
  copy: RoomMapCopy;
  imageUrl: string;
  finalFocus: () => null;
} = $props();

const title = $derived(formatRoomMapCopy(copy.dialogTitle, code));
const alt = $derived(formatRoomMapCopy(copy.mapAlt, code));
let viewport = $state<HTMLElement | null>(null);
let image: HTMLImageElement;
let zoom = $state(100);
let naturalWidth = $state(0);
let naturalHeight = $state(0);
const ratio = $derived(naturalHeight ? naturalWidth / naturalHeight : 2);

async function setZoom(percent: number, pointer?: WheelEvent) {
  const next = Math.max(75, Math.min(300, percent));
  if (!viewport || !image || next === zoom) return;

  // Keep the point under the pointer (or the middle of the viewport) in place.
  const before = image.getBoundingClientRect();
  const frame = viewport.getBoundingClientRect();
  const x = pointer?.clientX ?? frame.left + frame.width / 2;
  const y = pointer?.clientY ?? frame.top + frame.height / 2;
  const scale = next / zoom;
  zoom = next;
  await tick();
  if (!viewport || !image) return;
  const after = image.getBoundingClientRect();
  viewport.scrollBy(
    after.left + (x - before.left) * scale - x,
    after.top + (y - before.top) * scale - y,
  );
}

function handleWheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  void setZoom(zoom + (event.deltaY < 0 ? 10 : -10), event);
}
</script>

<Dialog.Root bind:open onOpenChange={() => (zoom = 100)}>
  <Dialog.Content
    class="@container/map flex max-h-[calc(100dvh-16px)] w-[calc(100%-16px)] max-w-6xl flex-col gap-2 p-[clamp(8px,2vw,16px)] sm:max-w-6xl"
    closeLabel={copy.close}
    {finalFocus}
  >
    <Dialog.Header class="min-h-9 shrink-0 justify-center [overflow-wrap:anywhere]">
      <Dialog.Title>{title}</Dialog.Title>
      <Dialog.Description class="sr-only sm:[@media(min-height:32rem)]:not-sr-only">
        {formatRoomMapCopy(copy.dialogDescription, code)}
      </Dialog.Description>
    </Dialog.Header>

    <ScrollArea
      bind:viewport
      orientation="both"
      viewportLabel={alt}
      class="min-h-0 w-full rounded-lg border bg-muted/20 [container-type:size]"
      style={`aspect-ratio: ${ratio}`}
      onwheel={handleWheel}
    >
      <div class="flex h-[100cqh] w-[100cqw]">
        <img
          bind:this={image}
          class="m-auto block h-auto max-w-none shrink-0"
          style:width={`min(${zoom}cqw, ${zoom * ratio}cqh)`}
          {alt}
          src={imageUrl}
          bind:naturalWidth
          bind:naturalHeight
        />
      </div>
    </ScrollArea>

    <div class="controls flex shrink-0 items-center justify-between gap-1">
      <div class="flex items-center">
        <Button
          icon={ZoomOutIcon}
          aria-label={copy.zoomOut}
          disabled={zoom <= 75}
          class="icon-action"
          size="icon"
          variant="outline"
          onclick={() => setZoom(zoom - 25)}
        />
        <Button
          aria-label={`${copy.resetZoom} · ${zoom}%`}
          title={copy.resetZoom}
          size="sm"
          variant="ghost"
          class="min-w-14 tabular-nums"
          onclick={() => setZoom(100)}
        >
          {zoom}%
        </Button>
        <Button
          icon={ZoomInIcon}
          aria-label={copy.zoomIn}
          disabled={zoom >= 300}
          class="icon-action"
          size="icon"
          variant="outline"
          onclick={() => setZoom(zoom + 25)}
        />
      </div>
      <Button
        icon={ExternalLinkIcon}
        href={imageUrl}
        target="_blank"
        rel="noopener noreferrer"
        variant="ghost"
        size="sm"
        title={copy.openImage}
        class="@max-[19rem]/map:icon-action @max-[19rem]/map:p-0"
      >
        <span class="@max-[19rem]/map:sr-only">{copy.openImage}</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* Keep four tap targets in one row when text is enlarged on a narrow screen. */
  @container map (width < 13rem) {
    .controls :global([data-slot="button"]) {
      --toolbar-face-inset: 0.125rem;
      width: auto;
      min-width: 44px;
      min-height: 44px;
      height: clamp(44px, 18cqw, 60px);
      padding: 0 0.25rem;
    }
  }
</style>
