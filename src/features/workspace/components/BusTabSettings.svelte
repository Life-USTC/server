<script lang="ts">
import * as Field from "#lib/components/ui/field/index.js";
import { Switch } from "#lib/components/ui/switch/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import type {
  BusSelection,
  WorkspaceBusCopy,
} from "@/features/workspace/lib/bus-tab-types";

let {
  busCopy,
  busPlannerReady,
  selection,
  onchange,
}: {
  busCopy: WorkspaceBusCopy;
  busPlannerReady: boolean;
  selection: BusSelection;
  onchange: (selection: BusSelection) => void;
} = $props();

const days = ["weekday", "saturday", "sunday"] as const;

function selectDayType(value: string) {
  const dayType = days.find((day) => day === value);
  if (dayType) onchange({ ...selection, dayType });
}
</script>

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
