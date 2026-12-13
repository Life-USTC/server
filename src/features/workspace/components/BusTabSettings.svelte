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

<Field.Set class="grid min-w-0 gap-3 @min-[35rem]/journey:grid-cols-[minmax(0,2fr)_minmax(13rem,1fr)]">
  <Field.Legend class="sr-only">{busCopy.changeRoute}</Field.Legend>
  <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] content-start items-center gap-1">
    <Field.Title id="bus-startCampusId">{busCopy.planner.start}</Field.Title>
    <Button
      aria-label={busCopy.planner.reverse}
      title={busCopy.planner.reverse}
      size="icon"
      class="size-11 @min-[35rem]/journey:col-start-2 @min-[35rem]/journey:row-span-2"
      disabled={!busPlannerReady}
      onclick={reverseBusStops}
      variant="outline"
    >
      <ArrowLeftRightIcon aria-hidden="true" />
    </Button>
    <Field.Title id="bus-endCampusId" class="justify-self-end @min-[35rem]/journey:justify-self-start">{busCopy.planner.end}</Field.Title>

    <div class="col-span-full grid min-w-0 grid-cols-2 gap-3 @min-[35rem]/journey:contents">
      {#each stops as stop (stop)}
        <ToggleGroup.Root
          aria-labelledby={`bus-${stop}`}
          class="grid w-full min-w-0 grid-cols-2 @lg/journey:grid-cols-3"
          required
          spacing={1}
          value={String(selection[stop] ?? "")}
          variant="outline"
          onValueChange={(value) => selectCampus(stop, value)}
        >
          {#each bus.campuses as campus (campus.id)}
            <ToggleGroup.Item
              class="min-h-11 w-full min-w-0 justify-center whitespace-normal px-0.5 wrap-anywhere"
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

  <div class="grid min-w-0 content-start gap-1">
    <Field.Title id="bus-settings-day-type-label">
      {busCopy.query.dayType}
    </Field.Title>
    <ToggleGroup.Root
      aria-labelledby="bus-settings-day-type-label"
      class="grid w-full grid-cols-3"
      spacing={1}
      required
      value={selection.dayType}
      variant="outline"
      onValueChange={selectDayType}
    >
      {#each days as day (day)}
        <ToggleGroup.Item
          class="min-h-11 min-w-0 whitespace-normal px-0.5 wrap-anywhere"
          disabled={!busPlannerReady}
          value={day}
        >
          {busCopy.dayType[day]}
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
