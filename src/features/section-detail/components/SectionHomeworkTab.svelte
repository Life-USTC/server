<script lang="ts">
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import { Button } from "#lib/components/ui/button/index.js";
import { formatMessage } from "@/features/section-detail/lib/display";
import {
  addCampusDays,
  campusWeekKeys,
  campusWeekStartKey,
  formatCampusDate,
  toCampusDateKey,
} from "@/lib/time/campus-date";
import SectionHomeworkListView from "./SectionHomeworkListView.svelte";
import type {
  SectionCopy,
  SectionHomework,
  SectionHomeworkCopy,
} from "./section-homework-tab-types";

type Props = {
  fmtDateTime: (value: string | Date | null | undefined) => string;
  homeworkCopy: SectionHomeworkCopy;
  homeworks: SectionHomework[];
  locale: string;
  showPersonalStatus?: boolean;
  sectionCopy: SectionCopy;
  selectHomework: (homework: SectionHomework) => void | Promise<void>;
  today: string;
};

let {
  fmtDateTime,
  homeworkCopy,
  homeworks,
  locale,
  showPersonalStatus = false,
  sectionCopy,
  selectHomework,
  today,
}: Props = $props();

let selectedDay = $state<string | null>(null);
let browsedWeek = $state<string | null>(null);

const copy = $derived(sectionCopy.homeworkDates);
const dueByDay = $derived.by(() => {
  const byDay = new Map<string, SectionHomework[]>();
  for (const homework of homeworks) {
    const day = toCampusDateKey(homework.submissionDueAt);
    if (!day) continue;
    const items = byDay.get(day);
    if (items) items.push(homework);
    else byDay.set(day, [homework]);
  }
  return byDay;
});
const dueDays = $derived([...dueByDay.keys()].sort());
const firstWeek = $derived(campusWeekStartKey(dueDays[0] ?? today));
const lastWeek = $derived(campusWeekStartKey(dueDays.at(-1) ?? today));
const initialWeek = $derived(
  campusWeekStartKey(
    dueDays.find((day) => day >= today) ?? dueDays.at(-1) ?? today,
  ),
);
const week = $derived(
  browsedWeek && browsedWeek >= firstWeek && browsedWeek <= lastWeek
    ? browsedWeek
    : initialWeek,
);
const days = $derived(campusWeekKeys(week));
const endOfWeek = $derived(days.at(-1) ?? week);
const sameYear = $derived(week.slice(0, 4) === endOfWeek.slice(0, 4));
const rangeLabel = $derived(
  `${formatCampusDate(week, "", locale, { month: "short", day: "numeric", year: "numeric" })} – ${formatCampusDate(endOfWeek, "", locale, { month: "short", day: "numeric", year: sameYear ? undefined : "numeric" })}`,
);
const activeDay = $derived(
  selectedDay && days.includes(selectedDay) && dueDays.length
    ? selectedDay
    : null,
);
const shownHomework = $derived(
  activeDay ? (dueByDay.get(activeDay) ?? []) : homeworks,
);

function moveWeek(offset: number) {
  browsedWeek = addCampusDays(week, offset);
  selectedDay = null;
}
</script>

<section class="grid gap-4">
  {#if dueDays.length}
    <section aria-label={copy.label} class="grid max-w-2xl min-w-0 gap-2 rounded-xl border bg-muted/25 p-2 sm:p-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant={activeDay ? "outline" : "default"} aria-pressed={!activeDay} onclick={() => { selectedDay = null; }}>{copy.all}</Button>
        <div class="flex flex-wrap items-center gap-1.5">
          {#if firstWeek !== lastWeek}
            <Button size="icon-sm" variant="ghost" icon={ChevronLeft} class="max-md:size-11" aria-label={copy.previousWeek} disabled={week <= firstWeek} onclick={() => moveWeek(-7)} />
          {/if}
          <span class="px-1 text-xs font-medium tabular-nums text-muted-foreground" aria-live="polite">
            {rangeLabel}
          </span>
          {#if firstWeek !== lastWeek}
            <Button size="icon-sm" variant="ghost" icon={ChevronRight} class="max-md:size-11" aria-label={copy.nextWeek} disabled={week >= lastWeek} onclick={() => moveWeek(7)} />
          {/if}
        </div>
      </div>
      <div class="grid grid-flow-col auto-cols-[minmax(2.75rem,1fr)] gap-1 overflow-x-auto p-0.5" data-homework-dates>
        {#each days as day (day)}
          {@const count = dueByDay.get(day)?.length ?? 0}
          <Button
            class="h-[4.25rem] min-w-11 flex-col gap-0.5 rounded-lg px-0.5 py-1"
            variant={activeDay === day ? "default" : "outline"}
            aria-pressed={activeDay === day}
            aria-current={today === day ? "date" : undefined}
            aria-label={formatMessage(copy.day, { date: formatCampusDate(day, "", locale, { dateStyle: "full" }), count: String(count) })}
            onclick={() => { selectedDay = day; }}
          >
            <span class="text-xs opacity-80">{formatCampusDate(day, "", locale, { weekday: "short" })}</span>
            <time class="text-base leading-tight tabular-nums" datetime={day}>{Number(day.slice(-2))}</time>
            <span class={['min-h-4 text-xs leading-4 tabular-nums', count > 0 && 'font-semibold']}>{count || ""}</span>
          </Button>
        {/each}
      </div>
    </section>
  {/if}
  <SectionHomeworkListView
    {fmtDateTime}
    {homeworkCopy}
    homeworks={shownHomework}
    {locale}
    {showPersonalStatus}
    {sectionCopy}
    {selectHomework}
    emptyDescription={activeDay ? copy.empty : sectionCopy.noHomework}
  />
</section>
