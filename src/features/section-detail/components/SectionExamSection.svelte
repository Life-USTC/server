<script lang="ts" module>
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import type { SectionCalendarEvent } from "../lib/section-detail-calendar-events";
import type { SectionDetailCopy } from "../lib/section-detail-controller-types";
import { sectionLocation } from "./SectionCalendarTab.svelte";

type ExamEvent = Extract<SectionCalendarEvent, { kind: "exam" }>;

export { examContent };
</script>

<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import SectionTimeline from "./SectionTimeline.svelte";

let {
  locale,
  events,
  sectionCopy,
}: {
  locale: string;
  events: ExamEvent[];
  sectionCopy: SectionDetailCopy["sectionDetail"];
} = $props();

// The schedule keeps completed exams and owns the deep links on the overview.
const items = $derived(events.map(event => ({
  key: event.id,
  id: event.id,
  date: event.dateKey,
  meta: event.time,
  title: event.title,
  tone: "error" as const,
  event,
})));
</script>

{#snippet examContent(event: ExamEvent, examLabel: string, mixed: boolean)}
  {@const name = event.examTypeLabel && event.examTypeLabel !== examLabel
    ? event.examTypeLabel : event.batch || examLabel}
  <p class="record-title"><AgendaEventTitle prefix={mixed ? examLabel : undefined} title={name} /></p>
  <div class="record-meta flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2">
    {#if event.title && event.title !== name && event.title !== examLabel}
      <span>{event.title}</span>
    {/if}
    {@render sectionLocation(event)}
  </div>
{/snippet}

{#if items.length}
  <SectionTimeline {items} {locale} {sectionCopy}>
    {#snippet itemContent(item)}
      {@render examContent(item.event, sectionCopy.examEvent, false)}
    {/snippet}
  </SectionTimeline>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.examEmpty} />
{/if}
