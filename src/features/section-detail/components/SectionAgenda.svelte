<script lang="ts">
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import AgendaDate from "#lib/components/calendar/AgendaDate.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import DayTimeline from "#lib/components/calendar/DayTimeline.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import {
  type AgendaItem,
  buildSectionAgenda,
} from "@/features/section-detail/lib/section-agenda";
import { sectionLectures } from "@/features/section-detail/lib/section-calendar-display";
import type { SectionCalendarEvent } from "@/features/section-detail/lib/section-detail-calendar-events";
import type {
  SectionDetailCopy,
  SectionHomework,
} from "@/features/section-detail/lib/section-detail-controller-types";
import { formatMessage } from "@/shared/lib/format-message";

let {
  events,
  homeworks,
  semesterEnd,
  locale,
  sectionCopy,
  homeworkCopy,
  roomMapCopy,
  personalReady,
  showPersonalStatus,
  selectHomework,
}: {
  events: SectionCalendarEvent[];
  homeworks: SectionHomework[];
  semesterEnd: Date | string | null | undefined;
  locale: string;
  sectionCopy: SectionDetailCopy["sectionDetail"];
  homeworkCopy: SectionDetailCopy["homeworks"];
  roomMapCopy: RoomMapCopy;
  personalReady: boolean;
  showPersonalStatus: boolean;
  selectHomework: (homework: SectionHomework) => void | Promise<void>;
} = $props();

let reference = $state(new Date());
const agenda = $derived(
  buildSectionAgenda({ events, homeworks, semesterEnd, reference }),
);
const lectureNumbers = $derived(
  new Map(sectionLectures(events).map((event, index) => [event.id, index + 1])),
);

onMount(() => {
  const timer = window.setInterval(() => {
    reference = new Date();
  }, 60_000);
  return () => window.clearInterval(timer);
});
</script>

{#if agenda.days.size}
  <div class="grid gap-1">
    {#each agenda.days as [date, items] (date)}
      <div class="grid min-w-0">
        <h3 class="pt-1 text-sm font-medium leading-5">
          {#if date}
            <AgendaDate {date} today={agenda.today} {locale} weekLabels={sectionCopy.timelineWeekLabels} />
          {:else}
            {sectionCopy.dateTBD}
          {/if}
        </h3>
        <DayTimeline compact {items} {locale} showMissingTime={date !== null} {itemContent} />
      </div>
    {/each}
  </div>
{:else if personalReady}
  <CollectionEmpty variant="quiet" description={sectionCopy.emptyTimeline} />
{/if}

{#snippet itemContent(item: AgendaItem)}
  {#if item.kind === "homework"}
    {@const homework = item.homework}
    <button class="record-title min-h-6 w-full text-left [overflow-wrap:anywhere] hover:underline pointer-coarse:-my-2 pointer-coarse:min-h-10" type="button" onclick={() => selectHomework(homework)}>
      <AgendaEventTitle prefix={sectionCopy.summaryHomework} title={homework.title} done={item.done} decorativePrefix />
    </button>
    {#if homework.descriptionPreview}
      <p class="record-meta line-clamp-3 max-w-prose [overflow-wrap:anywhere]">{homework.descriptionPreview}</p>
    {/if}
    {#if !item.date || homework.completionRequired === false || homework.isMajor || homework.requiresTeam || showPersonalStatus}
    <div class="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 [&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:whitespace-normal @max-[18rem]/calendar:[&_[data-slot=badge]]:h-auto">
      {#if !item.date}<span class="record-meta">{sectionCopy.noHomeworkDeadline}</span>{/if}
      {#if !showPersonalStatus && homework.completionRequired === false}<Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>{/if}
      {#if homework.isMajor}<Badge variant="outline">{homeworkCopy.tagMajor}</Badge>{/if}
      {#if homework.requiresTeam}<Badge variant="outline">{homeworkCopy.tagTeam}</Badge>{/if}
      {#if showPersonalStatus}
        <div class="min-w-0" role="group" aria-label={homeworkCopy.myStatus}>
          <HomeworkPersonalStatus
            completed={Boolean(item.done)}
            completionRequired={homework.completionRequired !== false}
            copy={homeworkCopy}
            relativeLabel={homework.submissionDueAt ? formatHomeworkDueRelativeTime(homework.submissionDueAt, reference, locale, homeworkCopy.dateTBD) : ""}
            overdue={homeworkDeadlineState(homework.submissionDueAt, reference) === "overdue"}
          />
        </div>
      {/if}
    </div>
    {/if}
  {:else}
    {@const location = item.event.location}
    {@const examName = item.event.kind === "exam"
      ? (item.event.examTypeLabel && item.event.examTypeLabel !== sectionCopy.examEvent
        ? item.event.examTypeLabel : item.event.batch || item.title)
      : ""}
    {@const showExamMode = item.kind === "exam" && item.title !== examName && item.title !== sectionCopy.examEvent}
    {#if item.kind === "class"}
      <p class="record-title">{formatMessage(sectionCopy.lectureNumber, { num: String(lectureNumbers.get(item.event.id) ?? "") })}</p>
    {:else}
      <p class="record-title"><AgendaEventTitle prefix={sectionCopy.examEvent} title={examName} /></p>
    {/if}
    {#if showExamMode || item.event.roomCodes?.length || location}
    <div class="record-meta flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2">
      {#if showExamMode}
        <span>{item.title}</span>
      {/if}
      {#if item.event.roomCodes?.length}
        {#each item.event.roomCodes as room (room)}
          <RoomMapPreview {locale} code={room} copy={roomMapCopy} showTriggerIcon={item.kind !== "class"} label={item.kind === "class" && item.event.roomCodes.length === 1 ? location || room : undefined} />
        {/each}
      {:else if item.event.kind === "class" && item.event.place}
        <PlaceLink target={item.event.place} label={location} />
      {:else}
        {#if location}<span>{location}</span>{/if}
      {/if}
    </div>
    {/if}
  {/if}
{/snippet}
