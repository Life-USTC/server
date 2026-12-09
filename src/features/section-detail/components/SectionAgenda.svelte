<script lang="ts">
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import type { SectionCalendarEvent } from "@/features/section-detail/lib/calendar";
import { formatMessage } from "@/features/section-detail/lib/display";
import { buildSectionAgenda } from "@/features/section-detail/lib/section-agenda";
import {
  calendarEventDetail,
  calendarEventLocation,
  sectionLectures,
} from "@/features/section-detail/lib/section-calendar-display";
import type {
  SectionDetailCopy,
  SectionHomework,
} from "@/features/section-detail/lib/section-detail-controller-types";
import SectionDatedTimeline from "./SectionDatedTimeline.svelte";
import type { SectionHomeworkCopy } from "./section-homework-tab-types";

let {
  events,
  homeworks,
  semesterEnd,
  locale,
  sectionCopy,
  homeworkCopy,
  roomMapCopy,
  showPersonalStatus,
  selectHomework,
}: {
  events: SectionCalendarEvent[];
  homeworks: SectionHomework[];
  semesterEnd: Date | string | null | undefined;
  locale: string;
  sectionCopy: SectionDetailCopy["sectionDetail"];
  homeworkCopy: SectionHomeworkCopy;
  roomMapCopy: RoomMapCopy;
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

{#snippet eventPrefix(label: string, decorative = false)}
  <span class="font-normal text-muted-foreground" aria-hidden={decorative ? "true" : undefined}>{label}｜</span>
{/snippet}

<p class="record-meta">{agenda.historical ? sectionCopy.archivedTimelineNote : sectionCopy.activeTimelineNote}</p>
{#if agenda.items.length}
  <SectionDatedTimeline items={agenda.items} {locale} undatedLabel={sectionCopy.dateTBD} today={agenda.today} nextWeek={agenda.nextWeek} weekLabels={sectionCopy.timelineWeekLabels}>
    {#snippet itemContent(item)}
      {#if item.kind === "homework"}
        {@const homework = item.homework}
        <button class="record-title min-h-6 w-full text-left [overflow-wrap:anywhere] hover:underline pointer-coarse:-my-2 pointer-coarse:min-h-10" type="button" onclick={() => selectHomework(homework)}>
          {@render eventPrefix(sectionCopy.routeTabs.homework, true)}<span class:line-through={item.done}>{homework.title}</span>
        </button>
        {#if homework.descriptionPreview}
          <p class="record-meta line-clamp-3 max-w-prose [overflow-wrap:anywhere]">{homework.descriptionPreview}</p>
        {/if}
        {#if !item.date || homework.completionRequired === false || homework.isMajor || homework.requiresTeam || showPersonalStatus}
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          {#if !item.date}<span class="record-meta">{sectionCopy.noHomeworkDeadline}</span>{/if}
          {#if !showPersonalStatus && homework.completionRequired === false}<Badge variant="outline">{homeworkCopy.noCompletionRequired}</Badge>{/if}
          {#if homework.isMajor}<Badge variant="outline">{homeworkCopy.tagMajor}</Badge>{/if}
          {#if homework.requiresTeam}<Badge variant="outline">{homeworkCopy.tagTeam}</Badge>{/if}
          {#if showPersonalStatus}
            <div role="group" aria-label={homeworkCopy.myStatus}>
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
        {@const examName = item.event.examTypeLabel && item.event.examTypeLabel !== sectionCopy.examEvent
          ? item.event.examTypeLabel
          : calendarEventDetail(item.event, sectionCopy.examBatch, item.title)}
        {@const showExamMode = item.kind === "exam" && item.title !== examName && item.title !== sectionCopy.examEvent}
        {@const location = calendarEventDetail(item.event, sectionCopy.location, calendarEventLocation(item.event))}
        {#if item.kind === "class"}
          <p class="record-title">{formatMessage(sectionCopy.lectureNumber, { num: String(lectureNumbers.get(item.event.id) ?? "") })}</p>
        {:else}
          <p class="record-title">{#if examName !== sectionCopy.examEvent}{@render eventPrefix(sectionCopy.examEvent)}{/if}{examName}</p>
        {/if}
        {#if showExamMode || item.event.roomCodes?.length || location}
        <div class="record-meta flex min-w-0 flex-wrap items-baseline gap-x-2">
          {#if showExamMode}
            <span>{item.title}</span>
          {/if}
          {#if item.event.roomCodes?.length}
            {#each item.event.roomCodes as room (room)}
              <RoomMapPreview {locale} code={room} copy={roomMapCopy} showTriggerIcon={item.kind !== "class"} label={item.kind === "class" && item.event.roomCodes.length === 1 ? location || room : undefined} />
            {/each}
          {:else}
            {#if location}<span>{location}</span>{/if}
          {/if}
        </div>
        {/if}
      {/if}
    {/snippet}
  </SectionDatedTimeline>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.emptyTimeline} />
{/if}
