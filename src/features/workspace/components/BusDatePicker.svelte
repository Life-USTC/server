<script lang="ts">
import CalendarDays from "@lucide/svelte/icons/calendar-days";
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
import { PopoverTitle } from "@ui-sdk/svelte/popover";
import { dateTimePickerCopy } from "#lib/components/date-time-picker-copy.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Popover from "#lib/components/ui/popover/index.js";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";
import { addCampusDays, formatCampusDate } from "@/lib/time/campus-date";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { page } from "$app/state";

let {
  date,
  today,
  busCopy,
  onDate,
}: {
  date: string;
  today: string;
  busCopy: WorkspaceBusCopy;
  onDate: (date: string) => void;
} = $props();

let open = $state(false);
const locale = $derived(page.data.locale ?? "zh-cn");
const calendarLocale = $derived(locale === "zh-cn" ? "zh-CN" : "en-US");
const pickerCopy = $derived(dateTimePickerCopy(locale));
const dateLabel = $derived.by(() => {
  const monthAndDay = { month: "short", day: "numeric" } as const;
  if (locale === "zh-cn") {
    const day = formatCampusDate(date, date, locale, monthAndDay);
    const weekday = formatCampusDate(date, "", locale, { weekday: "short" });
    return `${day} ${weekday}`;
  }
  return formatCampusDate(date, date, locale, {
    ...monthAndDay,
    weekday: "short",
  });
});

function selectDate(value: string) {
  open = false;
  if (value !== date) onDate(value);
}
</script>

<div class="flex max-w-full items-center">
  <Button variant="ghost" size="icon" class="h-11 w-[34px]" icon={ChevronLeft} aria-label={busCopy.previousDay} onclick={() => selectDate(addCampusDays(date, -1))} />
  <Popover.Root bind:open presentation="popover" modal={false}>
    <Popover.Trigger>
      {#snippet render({ props })}
        <Button {...props} variant="outline" title={busCopy.travelDate} class="min-h-11 min-w-0 shrink rounded-lg px-2 text-sm whitespace-normal tabular-nums max-md:text-sm">
          <CalendarDays class="size-4" aria-hidden="true" />
          <time datetime={date}>{dateLabel}</time>
        </Button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      side="bottom"
      align="end"
      sideOffset={8}
      collisionPadding={12}
      initialFocus={'[data-slot="calendar-day"][data-selected]'}
      class="max-h-[var(--available-height)] w-80 max-w-[min(calc(100%-24px),var(--available-width))] gap-1 overflow-y-auto p-2"
    >
      <PopoverTitle class="sr-only">{busCopy.chooseTravelDate}</PopoverTitle>
      <Calendar
        value={date}
        {today}
        deselectable
        locale={calendarLocale}
        weekdayFormat={locale === "zh-cn" ? "narrow" : "short"}
        timeZone={APP_TIME_ZONE}
        aria-label={busCopy.travelDate}
        class="w-full min-w-0 bg-transparent p-0"
        onValueChange={(value) => selectDate(typeof value === "string" ? value : date)}
      >
        <div class="flex items-center justify-between gap-1">
          <CalendarPrevious class="h-9" aria-label={pickerCopy.previous}><ChevronLeft class="size-4" aria-hidden="true" /></CalendarPrevious>
          <CalendarHeading class="sr-only" />
          <CalendarMonthSelect class="min-h-9 min-w-0 rounded-md border border-border px-1" aria-label={busCopy.travelMonth} />
          <CalendarYearSelect class="min-h-9 min-w-0 rounded-md border border-border px-1" aria-label={busCopy.travelYear} />
          <CalendarNext class="h-9" aria-label={pickerCopy.next}><ChevronRight class="size-4" aria-hidden="true" /></CalendarNext>
        </div>
        <CalendarGrid class="mt-1 w-full table-fixed">
          <CalendarWeekdays>
            {#snippet children(index)}<CalendarWeekday {index} class="h-8 text-xs font-medium" />{/snippet}
          </CalendarWeekdays>
          <CalendarWeeks>
            {#snippet children(cell)}
              <CalendarDay value={cell.date} class="h-9 w-auto rounded-md data-today:not-data-selected:bg-muted">
                {#snippet children(state)}{Number(state.date.slice(-2))}{/snippet}
              </CalendarDay>
            {/snippet}
          </CalendarWeeks>
        </CalendarGrid>
      </Calendar>
      <Button variant="ghost" class="min-h-9 self-end text-primary-text" onclick={() => selectDate(today)}>{busCopy.todayAction}</Button>
    </Popover.Content>
  </Popover.Root>
  <Button variant="ghost" size="icon" class="h-11 w-[34px]" icon={ChevronRight} aria-label={busCopy.nextDay} onclick={() => selectDate(addCampusDays(date, 1))} />
</div>
