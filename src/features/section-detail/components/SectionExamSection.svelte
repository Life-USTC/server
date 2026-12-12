<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import type { SectionCalendarEvent } from "../lib/section-detail-calendar-events";
import type { SectionDetailCopy } from "../lib/section-detail-controller-types";

type ExamEvent = Extract<SectionCalendarEvent, { kind: "exam" }>;

let {
  locale,
  events,
  fmtDate,
  heading,
  roomMapCopy,
  sectionCopy,
}: {
  locale: string;
  events: ExamEvent[];
  fmtDate: (value: string | Date | null | undefined) => string;
  heading: string;
  roomMapCopy: RoomMapCopy;
  sectionCopy: SectionDetailCopy["sectionDetail"];
} = $props();
</script>

{#snippet rooms(event: ExamEvent)}
  {#if event.roomCodes?.length}
    <span class="inline-flex flex-wrap gap-1">
      {#each event.roomCodes as room (room)}
        <RoomMapPreview tableCell {locale} code={room} copy={roomMapCopy} />
      {/each}
    </span>
  {:else}
    {event.location}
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
            {#if event.dateKey}{fmtDate(event.dateKey)}{:else}{sectionCopy.dateTBD}{/if}
          </td>
          <td class="whitespace-normal sm:whitespace-nowrap">
            {event.time}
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
