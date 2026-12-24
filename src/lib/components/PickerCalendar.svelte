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
</script>

<Calendar
  {value}
  {today}
  {timeZone}
  {deselectable}
  locale={locale === "zh-cn" ? "zh-CN" : "en-US"}
  aria-label={label}
  onValueChange={(value) => onDateChange(typeof value === "string" ? value : null)}
>
  <div class="flex items-center justify-between gap-1">
    <CalendarPrevious aria-label={copy.previous}><ChevronLeft /></CalendarPrevious>
    <CalendarHeading class="sr-only" />
    <CalendarMonthSelect class="min-w-0" aria-label={monthLabel} />
    <CalendarYearSelect class="min-w-0" aria-label={yearLabel} />
    <CalendarNext aria-label={copy.next}><ChevronRight /></CalendarNext>
  </div>
  <CalendarGrid class="w-56 max-w-full table-fixed">
    <CalendarWeekdays>
      {#snippet children(index)}<CalendarWeekday {index} />{/snippet}
    </CalendarWeekdays>
    <CalendarWeeks>
      {#snippet children(cell)}<CalendarDay value={cell.date} />{/snippet}
    </CalendarWeeks>
  </CalendarGrid>
</Calendar>
