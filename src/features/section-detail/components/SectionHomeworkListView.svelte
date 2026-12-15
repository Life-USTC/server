<script lang="ts">
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import HomeworkDescriptionPreview from "@/features/homeworks/components/HomeworkDescriptionPreview.svelte";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
import type {
  SectionDetailCopy,
  SectionHomework,
} from "@/features/section-detail/lib/section-detail-controller-types";
import {
  addCampusDays,
  campusWeekKeys,
  campusWeekStartKey,
  formatCampusDate,
  requireCampusDateKeyForValue,
  resolveCampusDate,
  toCampusDateKey,
} from "@/lib/time/campus-date";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";
import { formatMessage } from "@/shared/lib/format-message";

let {
  fmtDateTime,
  homeworkCopy,
  homeworks,
  locale,
  showPersonalStatus,
  sectionCopy,
  selectHomework,
}: {
  fmtDateTime: (value: string | Date | null | undefined) => string;
  homeworkCopy: SectionDetailCopy["homeworks"];
  homeworks: SectionHomework[];
  locale: string;
  showPersonalStatus: boolean;
  sectionCopy: SectionDetailCopy["sectionDetail"];
  selectHomework: (homework: SectionHomework) => void | Promise<void>;
} = $props();

let referenceDate = $state(new Date());
let selectedDay = $state<string | null>(null);
let browsedWeek = $state<string | null>(null);

const copy = $derived(sectionCopy.homeworkDates);
const today = $derived(requireCampusDateKeyForValue(referenceDate));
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
const rangeLabel = $derived.by(() => {
  const first = resolveCampusDate(week);
  const last = resolveCampusDate(endOfWeek);
  if (!first || !last) return "";
  return createShanghaiDateTimeFormatter(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).formatRange(first, last);
});
const activeDay = $derived(
  selectedDay && days.includes(selectedDay) && dueDays.length > 0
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

onMount(() => {
  const timer = window.setInterval(() => (referenceDate = new Date()), 60_000);
  return () => window.clearInterval(timer);
});
</script>

{#snippet personalStatus(homework: SectionHomework)}
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <HomeworkPersonalStatus
      completed={Boolean(homework.completion)}
      completionRequired={homework.completionRequired !== false}
      copy={homeworkCopy}
      relativeLabel={homework.submissionDueAt ? formatHomeworkDueRelativeTime(homework.submissionDueAt, referenceDate, locale, homeworkCopy.dateTBD) : ""}
      overdue={homeworkDeadlineState(homework.submissionDueAt, referenceDate) === "overdue"}
    />
    <Button size="sm" variant="link" class="hidden md:inline-flex" onclick={() => selectHomework(homework)}>{homeworkCopy.viewDetails}</Button>
  </div>
{/snippet}

{#snippet homeworkFlags(homework: SectionHomework)}
  {#if (!showPersonalStatus && homework.completionRequired === false) || homework.isMajor || homework.requiresTeam}
    <div class="flex min-w-0 flex-wrap gap-1.5">
      {#if !showPersonalStatus && homework.completionRequired === false}
        <Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>
      {/if}
      {#if homework.isMajor}<Badge variant="outline">{homeworkCopy.tagMajor}</Badge>{/if}
      {#if homework.requiresTeam}<Badge variant="outline">{homeworkCopy.tagTeam}</Badge>{/if}
    </div>
  {/if}
{/snippet}

{#if dueDays.length}
  <section aria-label={copy.label} class="grid min-w-0 gap-1.5 max-[360px]:-mx-3">
    <div class="flex flex-wrap items-center justify-between gap-1 max-[360px]:mx-3">
      <Button size="sm" variant={activeDay ? "ghost" : "secondary"} class="pointer-coarse:min-h-11" aria-pressed={!activeDay} onclick={() => { selectedDay = null; }}>
        {copy.all} <span class="tabular-nums text-muted-foreground">{homeworks.length}</span>
      </Button>
      <div class="ms-auto flex items-center gap-1">
        {#if firstWeek !== lastWeek}
          <Button size="icon-sm" variant="ghost" icon={ChevronLeft} class="pointer-coarse:size-11" aria-label={copy.previousWeek} disabled={week <= firstWeek} onclick={() => moveWeek(-7)} />
        {/if}
        <span class="text-xs tabular-nums text-muted-foreground" aria-live="polite">{rangeLabel}</span>
        {#if firstWeek !== lastWeek}
          <Button size="icon-sm" variant="ghost" icon={ChevronRight} class="pointer-coarse:size-11" aria-label={copy.nextWeek} disabled={week >= lastWeek} onclick={() => moveWeek(7)} />
        {/if}
      </div>
    </div>
    <div class="grid grid-cols-7 gap-0.5 rounded-xl bg-muted/60 p-1 max-[360px]:gap-0 max-[360px]:px-0.5">
      {#each days as day (day)}
        {@const count = dueByDay.get(day)?.length ?? 0}
        <Button
          variant={activeDay === day ? "primary" : "ghost"}
          class={["min-w-0 flex-col gap-0.5 rounded-lg px-0 py-1.5 md:gap-0.5 md:px-0 md:py-1.5", activeDay !== day && (count ? "bg-card text-primary-text shadow-xs" : "text-muted-foreground")]}
          aria-pressed={activeDay === day}
          aria-current={today === day ? "date" : undefined}
          aria-label={formatMessage(copy.day, { date: formatCampusDate(day, "", locale, { dateStyle: "full" }), count: String(count) })}
          onclick={() => { selectedDay = day === activeDay ? null : day; }}
        >
          <span class="text-xs">{formatCampusDate(day, "", locale, { weekday: "short" })}</span>
          <time class="text-base leading-5 tabular-nums" datetime={day}>{Number(day.slice(-2))}</time>
          <span class="min-h-4 text-xs leading-4 font-semibold tabular-nums">{count ? formatMessage(copy.count, { count: String(count) }) : ""}</span>
        </Button>
      {/each}
    </div>
  </section>
{/if}
{#if !shownHomework.length}
  <CollectionEmpty variant="quiet" description={activeDay ? copy.empty : sectionCopy.noHomework} />
{:else}
  <div class="min-w-0">
    <Table containerLabel={sectionCopy.homeworkHeading} class="max-md:[&_td]:px-2 max-md:[&_th]:px-2">
      <thead>
        <tr>
          <th>{sectionCopy.title}</th>
          <th>{sectionCopy.due}</th>
          <th class="hidden md:table-cell">{sectionCopy.flags}</th>
          {#if showPersonalStatus}<th>{homeworkCopy.myStatus}</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each shownHomework as homework (homework.id)}
          {@const deadline = homeworkDeadlineState(homework.submissionDueAt, referenceDate)}
          <tr class={homework.descriptionPreview ? "max-md:border-b-0" : undefined}>
            <td>
              <button
                class="min-h-11 max-w-full whitespace-normal text-left [overflow-wrap:anywhere] hover:underline"
                type="button"
                onclick={() => selectHomework(homework)}
              >
                <AgendaEventTitle prefix={sectionCopy.routeTabs.homework} title={homework.title} decorativePrefix />
              </button>
              <HomeworkDescriptionPreview text={homework.descriptionPreview} class="max-md:hidden" />
              <div class="md:hidden">{@render homeworkFlags(homework)}</div>
            </td>
            <td>
              <span class="whitespace-normal tabular-nums">{fmtDateTime(homework.submissionDueAt)}</span>
              {#if deadline !== "unset"}
                <div class="record-meta">{deadline === "overdue" ? sectionCopy.homeworkClosed : sectionCopy.homeworkOpen}</div>
              {/if}
            </td>
            <td class="hidden md:table-cell">{@render homeworkFlags(homework)}</td>
            {#if showPersonalStatus}
              <td><div role="group" aria-label={homeworkCopy.myStatus}>{@render personalStatus(homework)}</div></td>
            {/if}
          </tr>
          {#if homework.descriptionPreview}
            <tr class="md:hidden">
              <td colspan={showPersonalStatus ? 3 : 2} class="h-auto pb-3 pt-0">
                <span class="sr-only">{homework.title}</span>
                <HomeworkDescriptionPreview text={homework.descriptionPreview} />
              </td>
            </tr>
          {/if}
        {/each}
      </tbody>
    </Table>
  </div>
{/if}
