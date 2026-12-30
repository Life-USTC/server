<script lang="ts">
import { onMount, type Snippet } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import {
  formatHomeworkDueRelativeTime,
  homeworkDeadlineState,
} from "@/features/homeworks/lib/homework-presentation";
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
import { sectionLocation } from "./SectionCalendarTab.svelte";
import SectionTimeline from "./SectionTimeline.svelte";

let {
  examSchedule,
  events,
  homeworks,
  semesterEnd,
  locale,
  sectionCopy,
  homeworkCopy,
  personalReady,
  showPersonalStatus,
  selectHomework,
}: {
  examSchedule?: Snippet;
  events: SectionCalendarEvent[];
  homeworks: SectionHomework[];
  semesterEnd: Date | string | null | undefined;
  locale: string;
  sectionCopy: SectionDetailCopy["sectionDetail"];
  homeworkCopy: SectionDetailCopy["homeworks"];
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

{#if examSchedule && agenda.items.length && agenda.items.every((item) => item.kind === "exam")}
  <div id="timeline" class="min-w-0 scroll-mt-4">
    {@render examSchedule()}
  </div>
{:else}
  {@render examSchedule?.()}
  <section id="timeline" aria-labelledby="section-timeline-heading" class="grid min-w-0 scroll-mt-4 grid-cols-1 gap-1">
    <h2 id="section-timeline-heading" class="section-heading">{sectionCopy.timelineHeading}</h2>
    {#if agenda.items.length}
      <SectionTimeline items={agenda.items} today={agenda.today} {locale} {sectionCopy} {itemContent} />
    {:else if personalReady}
      <CollectionEmpty variant="quiet" description={sectionCopy.emptyTimeline} />
    {/if}
  </section>
{/if}

{#snippet itemContent(item: AgendaItem)}
  {#if item.kind === "homework"}
    {@const homework = item.homework}
    <button class="record-title min-h-6 w-full text-left [overflow-wrap:anywhere] hover:underline pointer-coarse:-my-2 pointer-coarse:min-h-10" type="button" onclick={() => selectHomework(homework)}>
      <AgendaEventTitle prefix={sectionCopy.summaryHomework} title={homework.title} done={item.done} decorativePrefix />
    </button>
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
  {:else if item.event.kind === "exam"}
    {@const exam = item.event}
    <a href={"#" + exam.id} class="record-title text-primary-text hover:underline">
      <AgendaEventTitle prefix={sectionCopy.examEvent} title={exam.examTypeLabel && exam.examTypeLabel !== sectionCopy.examEvent ? exam.examTypeLabel : exam.batch || sectionCopy.examEvent} />
    </a>
  {:else}
    {@const event = item.event}
    <p class="record-title">{formatMessage(sectionCopy.lectureNumber, { num: String(lectureNumbers.get(event.id) ?? "") })}</p>
    <div class="record-meta flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2">
      {@render sectionLocation(event)}
    </div>
  {/if}
{/snippet}
