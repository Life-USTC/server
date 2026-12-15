<script lang="ts">
import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Switch } from "#lib/components/ui/switch/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import type {
  BusSelection,
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";

let {
  bus,
  busCopy,
  busPlannerReady,
  selection,
  onchange,
  reverseBusStops,
}: {
  bus: WorkspaceBusData;
  busCopy: WorkspaceBusCopy;
  busPlannerReady: boolean;
  selection: BusSelection;
  onchange: (selection: BusSelection) => void;
  reverseBusStops: () => void;
} = $props();

const days = ["weekday", "saturday", "sunday"] as const;
const stops = ["startCampusId", "endCampusId"] as const;

function selectCampus(stop: (typeof stops)[number], value: string) {
  const id = Number(value);
  if (!value || !bus.campuses.some((campus) => campus.id === id)) return;
  const other = stop === "startCampusId" ? "endCampusId" : "startCampusId";
  if (id === selection[other]) reverseBusStops();
  else onchange({ ...selection, [stop]: id });
}

function selectDayType(value: string) {
  const dayType = days.find((day) => day === value);
  if (dayType) onchange({ ...selection, dayType });
}
</script>

<!-- Two four-column groups and Reverse fit in 26rem with 44px targets. -->
<Field.Set class="grid min-w-0 gap-3 @min-[35.5rem]/journey:grid-cols-[minmax(26rem,2fr)_minmax(9.25rem,1fr)] @min-[35.5rem]/journey:gap-x-1 @min-[41rem]/journey:gap-x-3">
  <Field.Legend class="sr-only">{busCopy.changeRoute}</Field.Legend>
  <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] content-start items-center gap-1">
    <Field.Title id="bus-startCampusId">{busCopy.planner.start}</Field.Title>
    <Button
      aria-label={busCopy.planner.reverse}
      title={busCopy.planner.reverse}
      size="icon"
      class="size-11 @min-[26rem]/journey:col-start-2 @min-[26rem]/journey:row-span-2"
      disabled={!busPlannerReady}
      onclick={reverseBusStops}
      variant="outline"
    >
      <ArrowLeftRightIcon aria-hidden="true" />
    </Button>
    <Field.Title id="bus-endCampusId" class="justify-self-end @min-[26rem]/journey:justify-self-start">{busCopy.planner.end}</Field.Title>

    <div class="col-span-full grid min-w-0 grid-cols-2 gap-3 @min-[26rem]/journey:contents">
      {#each stops as stop (stop)}
        <ToggleGroup.Root
          aria-labelledby={`bus-${stop}`}
          class="grid w-full min-w-0 grid-cols-1 @min-[12.25rem]/journey:grid-cols-2 @min-[26rem]/journey:grid-cols-4 @min-[26rem]/journey:@max-[41rem]/journey:gap-x-0.5"
          required
          spacing={1}
          value={String(selection[stop] ?? "")}
          variant="outline"
          onValueChange={(value) => selectCampus(stop, value)}
        >
          {#each bus.campuses as campus (campus.id)}
            <ToggleGroup.Item
              class="min-h-11 w-full min-w-0 justify-center text-balance whitespace-normal px-0.5 wrap-anywhere @min-[12.25rem]/journey:last:odd:col-span-2 @min-[26rem]/journey:px-0 @min-[26rem]/journey:@max-[41rem]/journey:text-[0.8125rem]"
              disabled={!busPlannerReady}
              value={String(campus.id)}
            >
              {campus.namePrimary}
            </ToggleGroup.Item>
          {/each}
        </ToggleGroup.Root>
      {/each}
    </div>
  </div>

  <div class="@container/schedule grid min-w-0 content-start gap-1">
    <Field.Title id="bus-settings-day-type-label">
      {busCopy.query.dayType}
    </Field.Title>
    <ToggleGroup.Root
      aria-labelledby="bus-settings-day-type-label"
      class="grid w-full grid-cols-1 @min-[9rem]/schedule:grid-cols-[minmax(0,1fr)_2.75rem_2.75rem] @min-[13rem]/schedule:grid-cols-3"
      spacing={1}
      required
      value={selection.dayType}
      variant="outline"
      onValueChange={selectDayType}
    >
      {#each days as day (day)}
        <ToggleGroup.Item
          aria-label={busCopy.dayType[day]}
          class="min-h-11 min-w-0 whitespace-normal px-0.5 wrap-anywhere @max-[13rem]/schedule:px-0 @max-[13rem]/schedule:text-[0.8125rem] @max-[13rem]/schedule:tracking-tight"
          disabled={!busPlannerReady}
          value={day}
        >
          {#if busCopy.compactDayType}
            <span class="@min-[9rem]/schedule:@max-[13rem]/schedule:hidden">{busCopy.dayType[day]}</span>
            <span class="hidden @min-[9rem]/schedule:@max-[13rem]/schedule:inline">{busCopy.compactDayType[day]}</span>
          {:else}
            {busCopy.dayType[day]}
          {/if}
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>

    <Field.Field
      class="min-h-11"
      data-disabled={!busPlannerReady ? "true" : undefined}
      orientation="horizontal"
    >
      <Field.Label for="bus-settings-show-departed-trips" class="min-h-11 flex-1">
        {busCopy.query.showDepartedTrips}
      </Field.Label>
      <Switch
        id="bus-settings-show-departed-trips"
        class="after:-inset-y-3.5"
        checked={selection.showDepartedTrips}
        disabled={!busPlannerReady}
        onCheckedChange={(showDepartedTrips) => onchange({ ...selection, showDepartedTrips })}
      />
    </Field.Field>
  </div>
</Field.Set>
