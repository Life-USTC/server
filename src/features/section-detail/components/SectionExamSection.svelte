<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import {
  calendarEventDetail,
  calendarEventLocation,
  calendarEventTime,
} from "@/features/section-detail/lib/section-calendar-display";
import type { SectionCalendarEvent } from "./section-calendar-tab-types";
export let locale = "";

type SectionExamCopy = {
  examEmpty: string;
  dateTBD: string;
  examEvent: string;
  examType: string;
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
</script>

{#snippet rooms(event: SectionCalendarEvent)}
  {#if event.roomCodes?.length}
    <span class="inline-flex flex-wrap gap-1">
      {#each event.roomCodes as room (room)}
        <RoomMapPreview tableCell {locale} code={room} copy={roomMapCopy} />
      {/each}
    </span>
  {:else}
    {calendarEventDetail(event, sectionCopy.location, calendarEventLocation(event, "—"))}
  {/if}
{/snippet}

{#if events.length > 0}
  <Table class="max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5" containerLabel={heading}>
    <caption class="sr-only">{heading}</caption>
    <thead>
      <tr>
        <th scope="col">{sectionCopy.examType}</th>
        <th scope="col">{sectionCopy.examDate}</th>
        <th scope="col">{sectionCopy.examTime}</th>
        <th scope="col">{sectionCopy.location}</th>
        <th scope="col">{sectionCopy.examMode}</th>
      </tr>
    </thead>
    <tbody>
      {#each events as event (event.id)}
        <tr id={event.id}>
          <td class="max-sm:whitespace-normal">
            <AgendaEventTitle prefix={sectionCopy.examEvent} title={event.examTypeLabel || sectionCopy.examEvent} />
          </td>
          <td class="whitespace-normal font-medium min-[360px]:whitespace-nowrap">
            {#if event.date}{fmtDate(event.date)}{:else}{sectionCopy.dateTBD}{/if}
          </td>
          <td class="whitespace-normal sm:whitespace-nowrap">
            {calendarEventTime(event, "—")}
          </td>
          <td class="whitespace-nowrap">
            {@render rooms(event)}
          </td>
          <td class="whitespace-normal [overflow-wrap:anywhere] sm:min-w-20">{event.title || "—"}</td>
        </tr>
      {/each}
    </tbody>
  </Table>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.examEmpty} />
{/if}
