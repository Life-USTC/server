<script lang="ts">
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
} from "@ui-sdk/svelte/calendar";
import { dateTimePickerCopy } from "#lib/components/date-time-picker-copy.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Switch } from "#lib/components/ui/switch/index.js";
import type {
  BusSelection,
  WorkspaceBusCopy,
} from "@/features/workspace/lib/bus-tab-types";
import { page } from "$app/state";

let {
  busCopy,
  busPlannerReady,
  date,
  today,
  onDate,
  selection,
  onchange,
}: {
  busCopy: WorkspaceBusCopy;
  busPlannerReady: boolean;
  date: string;
  today: string;
  onDate: (date: string) => void;
  selection: BusSelection;
  onchange: (selection: BusSelection) => void;
} = $props();

const locale = $derived(page.data.locale ?? "zh-cn");
const pickerCopy = $derived(dateTimePickerCopy(locale));
</script>

<div class="grid min-w-0 gap-2">
  {#if date === today}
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
  {/if}
  <Calendar
    class="w-full min-w-0 p-0"
    value={date}
    {today}
    weekdayFormat={locale === "zh-cn" ? "narrow" : "short"}
    timeZone="Asia/Shanghai"
    onValueChange={(value) => { if (typeof value === "string") onDate(value); }}
    locale={locale === "zh-cn" ? "zh-CN" : "en-US"}
    aria-label={busCopy.travelDate}
  >
    <div class="flex flex-wrap items-center justify-between gap-1">
      <CalendarPrevious aria-label={pickerCopy.previous}><ChevronLeft class="size-4" /></CalendarPrevious>
      <CalendarHeading class="sr-only" />
      <CalendarMonthSelect />
      <CalendarYearSelect />
      <CalendarNext aria-label={pickerCopy.next}><ChevronRight class="size-4" /></CalendarNext>
    </div>
    <CalendarGrid class="w-full table-fixed">
      <CalendarWeekdays>
        {#snippet children(index)}<CalendarWeekday {index} />{/snippet}
      </CalendarWeekdays>
      <CalendarWeeks>
        {#snippet children(cell)}
          <CalendarDay value={cell.date} class="h-10">
            {#snippet children(state)}{Number(state.date.slice(-2))}{/snippet}
          </CalendarDay>
        {/snippet}
      </CalendarWeeks>
    </CalendarGrid>
  </Calendar>
</div>
