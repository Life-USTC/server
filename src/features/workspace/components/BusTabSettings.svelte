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
import BusCampusPickerGroup from "./BusCampusPickerGroup.svelte";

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

function selectBusStart(startCampusId: number) {
  const { endCampusId } = selection;
  onchange({
    ...selection,
    startCampusId,
    endCampusId:
      startCampusId === endCampusId ? selection.startCampusId : endCampusId,
  });
}

function selectBusEnd(endCampusId: number) {
  const { startCampusId } = selection;
  onchange({
    ...selection,
    endCampusId,
    startCampusId:
      endCampusId === startCampusId ? selection.endCampusId : startCampusId,
  });
}

const days = ["weekday", "saturday", "sunday"] as const;
function selectDayType(value: string) {
  const dayType = days.find((day) => day === value);
  if (dayType) onchange({ ...selection, dayType });
}
</script>

<Field.Group class="gap-3">
  <Field.Set>
    <Field.Legend class="sr-only">{busCopy.workspaceTitle}</Field.Legend>
    <Field.Group class="gap-3">
      <BusCampusPickerGroup
        campuses={bus.campuses}
        disabled={!busPlannerReady}
        label={busCopy.planner.start}
        onSelect={selectBusStart}
        selectedCampusId={selection.startCampusId}
        idPrefix="bus-settings-start"
      />

      <Field.Field>
        <Button
          icon={ArrowLeftRightIcon}
          aria-label={busCopy.planner.reverse}
          class="h-11 w-full justify-center"
          disabled={!busPlannerReady}
          onclick={reverseBusStops}
          variant="outline"
        >
          {busCopy.planner.reverse}
        </Button>
      </Field.Field>

      <BusCampusPickerGroup
        campuses={bus.campuses}
        disabled={!busPlannerReady}
        label={busCopy.planner.end}
        onSelect={selectBusEnd}
        selectedCampusId={selection.endCampusId}
        idPrefix="bus-settings-end"
      />
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <Field.Set>
    <Field.Group class="gap-3">
      <Field.Field>
        <Field.Title id="bus-settings-day-type-label">
          {busCopy.query.dayType}
        </Field.Title>
        <ToggleGroup.Root
          aria-labelledby="bus-settings-day-type-label"
          class="grid w-full grid-cols-3"
          spacing={2}
          required
          value={selection.dayType}
          variant="outline"
          onValueChange={selectDayType}
        >
          {#each days as day (day)}
            <ToggleGroup.Item
              class="min-h-11 min-w-0 whitespace-normal px-1 wrap-anywhere"
              disabled={!busPlannerReady}
              value={day}
            >
              {busCopy.dayType[day]}
            </ToggleGroup.Item>
          {/each}
        </ToggleGroup.Root>
      </Field.Field>

      <Field.Field
        data-disabled={!busPlannerReady ? "true" : undefined}
        orientation="horizontal"
      >
        <Field.Content>
          <Field.Label for="bus-settings-show-departed-trips">
            {busCopy.query.showDepartedTrips}
          </Field.Label>
        </Field.Content>
        <Switch
          id="bus-settings-show-departed-trips"
          checked={selection.showDepartedTrips}
          disabled={!busPlannerReady}
          onCheckedChange={(showDepartedTrips) => onchange({ ...selection, showDepartedTrips })}
        />
      </Field.Field>
    </Field.Group>
  </Field.Set>
</Field.Group>
