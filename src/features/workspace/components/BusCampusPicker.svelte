<script lang="ts">
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import TableIcon from "@lucide/svelte/icons/table";
import type { Snippet } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type {
  BusCampusSummary,
  BusRouteSummary,
} from "@/features/bus/lib/bus-types";
import PlaceThumbnail from "@/features/campus-map/PlaceThumbnail.svelte";
import type { ShuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import { busBoardingPoint } from "../lib/bus";
import type { WorkspaceBusCopy, WorkspaceBusData } from "../lib/bus-tab-types";

interface Props {
  origins: BusCampusSummary[];
  routes: BusRouteSummary[];
  service: WorkspaceBusData["service"];
  busCopy: WorkspaceBusCopy;
  thumbnails: ShuttleThumbnails;
  additionalOrigins?: Snippet;
  onOrigin: (id: number) => void;
  onDirectory: () => void;
}

let {
  origins,
  routes,
  service,
  busCopy,
  thumbnails,
  additionalOrigins,
  onOrigin,
  onDirectory,
}: Props = $props();

function pointFor(origin: number) {
  const route = routes.find(({ stops }) =>
    stops.slice(0, -1).some(({ campus }) => campus.id === origin),
  );
  if (!route) return null;
  const table = service?.tables.find(
    ({ routeIds, pattern }) => pattern !== "off" && routeIds.includes(route.id),
  );
  return busBoardingPoint(thumbnails, route, origin, table?.url);
}
</script>

<section class="grid gap-3">
  <h2 class="text-base font-semibold">{busCopy.board.chooseOrigin}</h2>
  <div class="grid grid-cols-2 gap-2.5 @min-[736px]/bus:grid-cols-3 @min-[736px]/bus:gap-3.5">
    {#each origins as campus (campus.id)}
      {@const point = pointFor(campus.id)}
      <Button variant="ghost" size="block" class="h-auto min-w-0 flex-col items-stretch gap-0 overflow-hidden rounded-xl border p-0 text-left hover:border-primary"
        data-bus-origin={campus.id} onclick={() => onOrigin(campus.id)}>
        {#if point}
          <PlaceThumbnail site={point.site} tile={point.tile} class="h-[66px] w-full rounded-none @min-[736px]/bus:h-[86px]" zoom={0.43} />
        {:else}
          <span aria-hidden="true" class="h-[66px] bg-muted @min-[736px]/bus:h-[86px]"></span>
        {/if}
        <span class="flex min-h-11 justify-between gap-2 px-2.5 py-2.5 text-base font-semibold whitespace-normal @min-[736px]/bus:px-3.5">
          {campus.namePrimary}<ChevronRightIcon class="shrink-0 self-center text-muted-foreground" size={15} />
        </span>
      </Button>
    {/each}
    {@render additionalOrigins?.()}
  </div>
  <Button variant="ghost" class="min-h-11 w-full min-w-0 whitespace-normal text-primary-text" data-bus-all-routes onclick={onDirectory}>
    <TableIcon />{busCopy.board.allRoutes}<ChevronRightIcon />
  </Button>
</section>
