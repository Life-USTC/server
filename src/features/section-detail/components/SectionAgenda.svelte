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
import { buildSectionAgenda } from "@/features/section-detail/lib/section-agenda";
import {
  calendarEventDetail,
  calendarEventLocation,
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

onMount(() => {
  const timer = window.setInterval(() => {
    reference = new Date();
  }, 60_000);
  return () => window.clearInterval(timer);
});
</script>

<p class="record-meta">{agenda.historical ? sectionCopy.archivedTimelineNote : sectionCopy.activeTimelineNote}</p>
{#if agenda.items.length}
  <SectionDatedTimeline items={agenda.items} {locale} undatedLabel={sectionCopy.dateTBD}>
    {#snippet itemContent(item)}
      {#if item.kind === "homework"}
        {@const homework = item.homework}
        <button class="record-title min-h-6 w-full text-left [overflow-wrap:anywhere] hover:underline pointer-coarse:-my-2 pointer-coarse:min-h-10" class:line-through={item.done} type="button" onclick={() => selectHomework(homework)}>
          {homework.title}
        </button>
        {#if homework.descriptionPreview}
          <p class="record-meta line-clamp-3 max-w-prose [overflow-wrap:anywhere]">{homework.descriptionPreview}</p>
        {/if}
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <span class="record-meta">{sectionCopy.routeTabs.homework}</span>
          {#if !item.date}<span class="record-meta">· {sectionCopy.noHomeworkDeadline}</span>{/if}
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
      {:else}
        <p class="record-title">{item.title}</p>
        <div class="record-meta flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span>{item.kind === "exam" ? sectionCopy.examEvent : sectionCopy.classEvent}</span>
          {#if item.event.roomCodes?.length}
            {#each item.event.roomCodes as room (room)}
              <RoomMapPreview {locale} code={room} copy={roomMapCopy} label={item.kind === "class" && item.event.roomCodes.length === 1 ? calendarEventLocation(item.event, room) : undefined} />
            {/each}
          {:else}
            {@const location = calendarEventDetail(item.event, sectionCopy.location, calendarEventLocation(item.event))}
            {#if location}<span>{location}</span>{/if}
          {/if}
        </div>
      {/if}
    {/snippet}
  </SectionDatedTimeline>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.emptyTimeline} />
{/if}
