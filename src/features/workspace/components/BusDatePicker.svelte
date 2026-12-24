<script lang="ts">
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import { PopoverTitle } from "@ui-sdk/svelte/popover";
import PickerCalendar from "#lib/components/PickerCalendar.svelte";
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
      class="max-h-[var(--available-height)] w-auto max-w-[min(calc(100%-24px),var(--available-width))] gap-0 overflow-y-auto p-0"
    >
      <PopoverTitle class="sr-only">{busCopy.chooseTravelDate}</PopoverTitle>
      <PickerCalendar
        value={date}
        {today}
        {locale}
        deselectable
        timeZone={APP_TIME_ZONE}
        label={busCopy.travelDate}
        monthLabel={busCopy.travelMonth}
        yearLabel={busCopy.travelYear}
        onDateChange={(value) => selectDate(value ?? date)}
      />
      <Button variant="ghost" class="m-2 min-h-9 self-end text-primary-text" onclick={() => selectDate(today)}>{busCopy.todayAction}</Button>
    </Popover.Content>
  </Popover.Root>
  <Button variant="ghost" size="icon" class="h-11 w-[34px]" icon={ChevronRight} aria-label={busCopy.nextDay} onclick={() => selectDate(addCampusDays(date, 1))} />
</div>
