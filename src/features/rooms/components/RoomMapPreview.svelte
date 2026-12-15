<script lang="ts">
import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
import MapPinnedIcon from "@lucide/svelte/icons/map-pinned";
import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
import ZoomInIcon from "@lucide/svelte/icons/zoom-in";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Popover from "#lib/components/ui/popover/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { cn } from "#lib/utils.js";
import { roomCodeFromLocation, venueLabel } from "../lib/room-code";
import { createRoomMapImage } from "../lib/room-map-image.svelte";
import {
  formatRoomMapCopy,
  isRoomMapResult,
  type RoomMapCopy,
  type RoomMapResult,
} from "../lib/room-map-types";
import RoomMapDialog from "./RoomMapDialog.svelte";
import RoomMapImageStatus from "./RoomMapImageStatus.svelte";

let {
  code,
  copy,
  locale,
  initialMap = null,
  label,
  inline = false,
  showHeading = true,
  showTriggerIcon = true,
  className,
  tableCell = false,
}: {
  code: string;
  copy: RoomMapCopy;
  locale: string;
  initialMap?: RoomMapResult | null;
  label?: string;
  inline?: boolean;
  showHeading?: boolean;
  showTriggerIcon?: boolean;
  className?: string;
  tableCell?: boolean;
} = $props();

const raw = $derived(code.trim());
const normalizedCode = $derived(
  initialMap?.code ?? roomCodeFromLocation(raw) ?? "",
);
const owner = $derived(`${locale}:${raw}`);
const triggerLabel = $derived(
  formatRoomMapCopy(copy.triggerLabel, label ?? normalizedCode),
);
const mapAlt = $derived(formatRoomMapCopy(copy.mapAlt, normalizedCode));
const dialogTitle = $derived(
  formatRoomMapCopy(copy.dialogTitle, normalizedCode),
);

const preview = createRoomMapImage();
let previewLink = $state<HTMLAnchorElement | null>(null);
let fetched = $state.raw<{ owner: string; map: RoomMapResult } | null>(null);
let failed = $state(false);
let previewOpen = $state(false);
let dialogOpen = $state(false);
let trigger = $state<HTMLAnchorElement | null>(null);
let previewContent = $state<HTMLDivElement | null>(null);
let opener: HTMLElement | null = null;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
let suppressPreview = false;
let activeRoom: string | undefined;

const map = $derived(
  initialMap ?? (fetched?.owner === owner ? fetched.map : null),
);
let attempts = 0;
let retried = $state.raw<{ original: string; src: string }>();
const image = $derived.by(() => {
  if (!map || map.status === "unavailable") return null;
  const url = map.imageUrl ?? map.sourceImageUrl;
  if (!url) return null;
  return retried?.original === url ? retried : { original: url, src: url };
});
const location = $derived(
  [map?.building, map?.floor && copy.floorName.replace("{floor}", map.floor)]
    .filter(Boolean)
    .join(" · "),
);

// Close the old overlay before SvelteKit reuses this component for another room.
$effect.pre(() => {
  if (activeRoom === owner) return;
  activeRoom = owner;
  opener = null;
  previewOpen = false;
  dialogOpen = false;
  failed = false;
  return () => clearTimeout(closeTimer);
});

$effect(() => {
  if (!previewOpen || map || !raw) return;
  const controller = new AbortController();
  void loadMap(raw, owner, controller.signal);
  return () => controller.abort();
});

async function loadMap(
  room: string,
  requestedOwner: string,
  signal: AbortSignal,
) {
  failed = false;
  try {
    // The API checks length before normalizing full-width and compatibility characters.
    const response = await fetch(
      `/api/catalog/rooms/${encodeURIComponent(room)}/map`,
      {
        headers: { accept: "application/json" },
        signal,
      },
    );
    if (!response.ok)
      throw new Error(`Room map request failed: ${response.status}`);
    const body: unknown = await response.json();
    if (!isRoomMapResult(body) || body.code !== normalizedCode)
      throw new Error("Invalid room map response");
    if (!signal.aborted) fetched = { owner: requestedOwner, map: body };
  } catch {
    if (!signal.aborted) failed = true;
  }
}

function keepPreviewOpen() {
  clearTimeout(closeTimer);
}

function dismissPreview() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    if (!previewContent?.contains(document.activeElement)) previewOpen = false;
  }, 150);
}

function handlePreviewIntent(event: PointerEvent | FocusEvent) {
  if (
    dialogOpen ||
    suppressPreview ||
    (event instanceof PointerEvent && event.pointerType === "touch")
  )
    return;
  keepPreviewOpen();
  previewOpen = true;
}

function retryImage(focus: HTMLElement | null) {
  if (!image) return;
  focus?.focus({ preventScroll: true });
  // Share one fresh request across both views, even for a cached HTTP error.
  const url = new URL(image.original, document.baseURI);
  url.searchParams.set("retry", `${Date.now()}-${++attempts}`);
  retried = { original: image.original, src: url.href };
}

function openMap(event: MouseEvent & { currentTarget: HTMLElement }) {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  // The popover unmounts when the dialog opens. Its room link stays in the page.
  opener = inline ? event.currentTarget : trigger;
  keepPreviewOpen();
  previewOpen = false;
  dialogOpen = true;
}

function restoreTriggerFocus() {
  suppressPreview = true;
  opener?.focus({ preventScroll: true });
  suppressPreview = false;
  return null;
}
</script>

{#snippet mapDetails()}
  <div class="grid min-w-0 gap-3">
    {#if showHeading || location || map?.status === "highlighted"}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0 [overflow-wrap:anywhere]">
          {#if showHeading}<p class="font-medium">{normalizedCode}</p>{/if}
          {#if location}<p class="text-muted-foreground text-xs">{location}</p>{/if}
        </div>
        {#if map?.status === "highlighted"}
          <Badge class="h-auto max-w-full whitespace-normal text-left" variant="secondary">{copy.highlighted}</Badge>
        {/if}
      </div>
    {/if}

    {#if !map && !failed}
      <Skeleton class="aspect-video w-full rounded-xl" />
      <p role="status" class="text-muted-foreground text-xs">{copy.loading}</p>
    {:else if failed}
      <Alert.Message variant="destructive">{copy.fetchError}</Alert.Message>
    {:else if image}
      {#if map?.status === "overview"}
        <p class="text-muted-foreground text-sm">{copy.overview}</p>
      {/if}
      <div class="relative rounded-xl">
        <Button
          bind:ref={previewLink}
          href={image.original}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          class={cn(
            "block w-full cursor-zoom-in overflow-hidden rounded-xl border-border p-0 hover:border-ring md:p-0",
            preview.status && "bg-muted/30",
          )}
          variant="ghost"
          onclick={openMap}
        >
          {#key image.src}
            <img
              {@attach preview.observe}
              alt={mapAlt}
              class={cn(
                "w-full object-contain",
                !inline && "max-h-64",
                preview.status && "invisible aspect-[2/1]",
              )}
              decoding="async"
              loading="lazy"
              src={image.src}
            />
          {/key}
        </Button>
        <RoomMapImageStatus status={preview.status} {copy} />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        {#if preview.status === "failed"}
          <Button
            icon={RefreshCwIcon}
            size="sm"
            variant="outline"
            onclick={() => retryImage(previewLink)}
          >
            {copy.retry}
          </Button>
        {/if}
        <Button
          icon={ZoomInIcon}
          class="[@media(scripting:none)]:hidden"
          size="sm"
          variant="outline"
          aria-haspopup="dialog"
          onclick={openMap}
        >
          {copy.openMap}
        </Button>
        {#if map?.sourceImageUrl}
          <Button
            icon={ExternalLinkIcon}
            href={map.sourceImageUrl}
            rel="noopener noreferrer"
            size="sm"
            target="_blank"
            variant="ghost"
            class="max-w-full whitespace-normal text-left"
          >
            {copy.sourceImage}
          </Button>
        {/if}
      </div>
    {:else if map}
      <Alert.Message>{copy.unavailableDescription}</Alert.Message>
    {/if}
  </div>
{/snippet}

{#if inline}
  <div class={className}>{@render mapDetails()}</div>
{:else if !normalizedCode}
  <span class="min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere]">{venueLabel(raw, label)}</span>
{:else}
  <Popover.Root bind:open={previewOpen}>
    <a
      aria-haspopup="dialog"
      aria-expanded={previewOpen}
      bind:this={trigger}
      href={`/catalog/rooms/${encodeURIComponent(raw)}`}
      aria-label={triggerLabel}
      class={cn("inline-flex max-w-full items-baseline gap-1 text-foreground no-underline", tableCell && "align-middle", className)}
      onfocus={handlePreviewIntent}
      onpointerenter={handlePreviewIntent}
      onpointerleave={dismissPreview}
      onblur={dismissPreview}
    >
      {#if showTriggerIcon}
        <MapPinnedIcon class="size-4 shrink-0 self-center" aria-hidden="true" />
      {/if}
      <span class="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{label ?? normalizedCode}</span>
    </a>
    <Popover.Content
      anchor={trigger}
      align="start"
      class="max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto"
      sideOffset={8}
      bind:ref={previewContent}
      initialFocus="none"
      finalFocus="none"
      onpointerenter={keepPreviewOpen}
      onpointerleave={dismissPreview}
      onfocusin={keepPreviewOpen}
      onfocusout={dismissPreview}
    >
      <Popover.Title class="sr-only">{dialogTitle}</Popover.Title>
      {@render mapDetails()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#if image}
  {#key owner}
    <RoomMapDialog
      bind:open={dialogOpen}
      code={normalizedCode}
      {copy}
      imageUrl={image.original}
      src={image.src}
      {retryImage}
      finalFocus={restoreTriggerFocus}
    />
  {/key}
{/if}
