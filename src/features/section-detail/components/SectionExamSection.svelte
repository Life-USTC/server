<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import {
  calendarEventDetail,
  calendarEventLocation,
  calendarEventTime,
} from "@/features/section-detail/lib/section-calendar-display";
import SectionDatedTimeline from "./SectionDatedTimeline.svelte";
import type { SectionCalendarEvent } from "./section-calendar-tab-types";
export let locale = "";

type SectionExamCopy = {
  examEmpty: string;
  dateTBD: string;
  examBatch: string;
  examCount: string;
  examDate: string;
  examMode: string;
  examTime: string;
  location: string;
};

export let events: SectionCalendarEvent[];
export let fmtDate: (value: string | Date | null | undefined) => string;
export let heading: string;
export let roomMapCopy: RoomMapCopy;
export let sectionCopy: SectionExamCopy;
export let view: "cards" | "list";

$: timelineItems = events.map((event) => ({
  key: event.id,
  id: event.id,
  title: event.title || heading,
  date: event.dateKey,
  meta: calendarEventTime(event),
  tone: "error" as const,
  event,
}));
</script>

{#snippet rooms(event: SectionCalendarEvent, tableCell: boolean)}
  {#if event.roomCodes?.length}
    <span class="inline-flex flex-wrap gap-1">
      {#each event.roomCodes as room (room)}
        <RoomMapPreview {tableCell} {locale} code={room} copy={roomMapCopy} />
      {/each}
    </span>
  {:else}
    {calendarEventDetail(event, sectionCopy.location, calendarEventLocation(event, "—"))}
  {/if}
{/snippet}

{#if events.length > 0}
  <ResponsiveCollection {view}>
    {#snippet mobile()}
      <SectionDatedTimeline items={timelineItems} {locale} undatedLabel={sectionCopy.dateTBD}>
        {#snippet itemContent({ title, event })}
          <p class="record-title">{title}</p>
          <div class="record-meta">{@render rooms(event, false)}</div>
          <p class="record-meta">{calendarEventDetail(event, sectionCopy.examBatch, "—")} · {sectionCopy.examCount} {calendarEventDetail(event, sectionCopy.examCount, "—")}</p>
        {/snippet}
      </SectionDatedTimeline>
    {/snippet}
    {#snippet desktop()}
    <Table
      class="min-w-[52rem] md:min-w-0"
      containerLabel={heading}

    >
      <caption class="sr-only">{heading}</caption>
      <thead>
        <tr>
          <th scope="col">{sectionCopy.examBatch}</th>
          <th scope="col">{sectionCopy.examDate}</th>
          <th scope="col">{sectionCopy.examTime}</th>
          <th scope="col">{sectionCopy.location}</th>
          <th scope="col">{sectionCopy.examMode}</th>
          <th scope="col">{sectionCopy.examCount}</th>
        </tr>
      </thead>
      <tbody>
        {#each events as event (event.id)}
          <tr id={event.id}>
            <td class="whitespace-nowrap">
              {calendarEventDetail(event, sectionCopy.examBatch, "—")}
            </td>
            <td class="whitespace-nowrap font-medium">
              {#if event.date}{fmtDate(event.date)}{:else}{sectionCopy.dateTBD}{/if}
            </td>
            <td class="whitespace-nowrap">
              {calendarEventTime(event, "—")}
            </td>
            <td class="whitespace-nowrap">
              {@render rooms(event, true)}
            </td>
            <td class="whitespace-nowrap">{event.title || "—"}</td>
            <td class="whitespace-nowrap text-left tabular-nums">
              {calendarEventDetail(event, sectionCopy.examCount, "—")}
            </td>
          </tr>
        {/each}
      </tbody>
    </Table>
    {/snippet}
  </ResponsiveCollection>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.examEmpty} />
{/if}
