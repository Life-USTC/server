<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionViewToggle from "#lib/components/CollectionViewToggle.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import * as Item from "#lib/components/ui/item/index.js";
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
export let viewCopy: { label: string; cards: string; table: string };
let view: "cards" | "list" = "cards";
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
  <CollectionViewToggle {view} copy={viewCopy} onChange={(next) => { view = next; }} />
  <ResponsiveCollection {view}>
    {#snippet mobile()}
      <Item.Group>
        {#each events as event (event.id)}
          <MobileListCard variant="outline" id={event.id}>
            <Item.Content class="min-w-0 gap-1">
              <Item.Title class="line-clamp-none">{event.title || heading}</Item.Title>
              <Item.Description class="line-clamp-none flex flex-wrap gap-x-3 gap-y-1">
                <span>{event.date ? fmtDate(event.date) : sectionCopy.dateTBD} · {calendarEventTime(event, "—")}</span>
                <span>{@render rooms(event, false)}</span>
              </Item.Description>
              <Item.Description class="line-clamp-none">{calendarEventDetail(event, sectionCopy.examBatch, "—")} · {sectionCopy.examCount} {calendarEventDetail(event, sectionCopy.examCount, "—")}</Item.Description>
            </Item.Content>
          </MobileListCard>
        {/each}
      </Item.Group>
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
