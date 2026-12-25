<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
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

let {
  value,
  locale,
  label,
  monthLabel,
  yearLabel,
  today,
  timeZone,
  deselectable = false,
  onDateChange,
}: {
  value: string | null;
  locale: "zh-cn" | "en-us";
  label: string;
  monthLabel?: string;
  yearLabel?: string;
  today?: string;
  timeZone?: string;
  deselectable?: boolean;
  onDateChange: (date: string | null) => void;
} = $props();

const copy = $derived(dateTimePickerCopy(locale));
const selectClass =
  "h-9 w-full min-w-0 cursor-pointer appearance-none rounded-md border border-input bg-background ps-[min(0.5rem,8px)] pe-[min(1.5rem,24px)] font-medium tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
const selectChevronClass =
  "pointer-events-none absolute end-[min(0.375rem,6px)] top-1/2 size-[min(0.75rem,12px)] -translate-y-1/2 text-muted-foreground";
const arrowClass =
  "size-[min(2.25rem,12vw)] shrink-0 text-muted-foreground hover:text-foreground";
</script>

<Calendar
  {value}
  {today}
  {timeZone}
  {deselectable}
  locale={locale === "zh-cn" ? "zh-CN" : "en-US"}
  weekStartsOn={0}
  weekdayFormat={locale === "zh-cn" ? "narrow" : "short"}
  aria-label={label}
  class="w-[min(18.5rem,calc(100dvw-24px))] max-w-full"
  onValueChange={(value) => onDateChange(typeof value === "string" ? value : null)}
>
  <div class="mb-2 flex items-center justify-between gap-1">
    <CalendarPrevious class={arrowClass} aria-label={copy.previous}>
      <ChevronLeft class="size-4" aria-hidden="true" />
    </CalendarPrevious>
    <CalendarHeading class="sr-only" />
    <div class="flex min-w-0 items-center gap-1">
      <div class="relative min-w-0">
        <CalendarYearSelect class={selectClass} aria-label={yearLabel ?? (locale === "zh-cn" ? "年份" : "Year")}>
          {#snippet children(state)}
            {#each state.options as option (option.value)}
              <option value={option.value} disabled={option.disabled} selected={option.value === state.value}>{option.value}</option>
            {/each}
          {/snippet}
        </CalendarYearSelect>
        <ChevronDown class={selectChevronClass} aria-hidden="true" />
      </div>
      <div class="relative min-w-0">
        <CalendarMonthSelect class={selectClass} aria-label={monthLabel ?? (locale === "zh-cn" ? "月份" : "Month")}>
          {#snippet children(state)}
            {#each state.options as option (option.value)}
              <option value={option.value} disabled={option.disabled} selected={option.value === state.value}>{option.value}</option>
            {/each}
          {/snippet}
        </CalendarMonthSelect>
        <ChevronDown class={selectChevronClass} aria-hidden="true" />
      </div>
    </div>
    <CalendarNext class={arrowClass} aria-label={copy.next}>
      <ChevronRight class="size-4" aria-hidden="true" />
    </CalendarNext>
  </div>
  <CalendarGrid class="w-full table-fixed">
    <CalendarWeekdays>
      {#snippet children(index)}
        <CalendarWeekday {index} class="h-7 text-[min(0.75rem,5dvw)] leading-4 font-medium" />
      {/snippet}
    </CalendarWeekdays>
    <CalendarWeeks>
      {#snippet children(cell)}
        <CalendarDay
          value={cell.date}
          class="h-[min(2.5rem,calc((100dvw-24px-1rem)/7))] w-auto rounded-lg tabular-nums data-selected:font-semibold data-today:font-semibold data-today:underline data-today:underline-offset-4"
        >{Number(cell.date.slice(-2))}</CalendarDay>
      {/snippet}
    </CalendarWeeks>
  </CalendarGrid>
</Calendar>
