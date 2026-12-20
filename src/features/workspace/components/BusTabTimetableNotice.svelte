<script lang="ts">
import type {
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";

let {
  bus,
  busCopy,
  busShowsEstimatedHint,
}: {
  bus: WorkspaceBusData;
  busCopy: WorkspaceBusCopy;
  busShowsEstimatedHint: boolean;
} = $props();

const notice = $derived(
  bus.service?.season || bus.service?.status === "unpublished"
    ? null
    : bus.notice,
);
</script>

{#if notice?.message || busShowsEstimatedHint}
  <div class="grid min-w-0 justify-items-end gap-2 text-right text-muted-foreground text-xs">
    {#if notice?.message}
      {#if notice.url}
        <a
          class="max-w-full break-words underline underline-offset-2"
          href={notice.url}
          rel="noreferrer"
          target="_blank"
        >
          {notice.message}
        </a>
      {:else}
        <p>{notice.message}</p>
      {/if}
    {/if}
    {#if busShowsEstimatedHint}
      <p class="max-w-full break-words">{busCopy.planner.estimatedHint}</p>
    {/if}
  </div>
{/if}
