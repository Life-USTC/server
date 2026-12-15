<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import { reloadPage } from "#lib/browser/confirmation.js";
import { Button } from "#lib/components/ui/button/index.js";
import type { HomeViewerData } from "@/features/workspace/lib/workspace-controller-types";

const descriptionId = $props.id();
let {
  copy,
  stale,
}: {
  copy: HomeViewerData["copy"]["workspace"]["linkHub"];
  stale: boolean;
} = $props();
</script>

<div class="col-span-full flex min-w-0 items-start gap-2 px-2 py-1.5 text-sm text-destructive" role="alert">
  <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
  <div class="grid min-w-0 grid-cols-1 justify-items-start gap-1.5 [overflow-wrap:anywhere]">
    {#if stale}
      <span id={descriptionId}>{copy.sessionChanged}</span>
      <Button
        variant="outline"
        aria-describedby={descriptionId}
        class="h-auto max-w-full scroll-my-24 whitespace-normal px-3 py-2"
        onclick={reloadPage}
      >
        {copy.reload}
      </Button>
    {:else}
      <h3 class="text-sm font-medium">{copy.pinFailedDescription}</h3>
    {/if}
  </div>
</div>
