<script lang="ts">
import ImageOffIcon from "@lucide/svelte/icons/image-off";
import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
import type { RoomMapCopy } from "../lib/room-map-types";

let {
  status,
  copy,
}: {
  status: "loading" | "failed" | undefined;
  copy: RoomMapCopy;
} = $props();
</script>

<div
  role="status"
  class="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] px-3 text-sm text-muted-foreground"
>
  {#if status === "failed"}
    <ImageOffIcon aria-hidden="true" class="size-5 shrink-0" />
    <span class="min-w-0 text-pretty [overflow-wrap:anywhere]">{copy.imageError}</span>
  {:else if status === "loading"}
    <LoaderCircleIcon aria-hidden="true" class="size-4 shrink-0 motion-safe:animate-spin" />
    <span>{copy.loading}</span>
  {/if}
</div>
