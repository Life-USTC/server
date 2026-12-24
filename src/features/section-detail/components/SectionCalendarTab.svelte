<script lang="ts">
import TeacherIcon from "@lucide/svelte/icons/user-round";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import { sectionLessonRows } from "@/features/section-detail/lib/section-calendar-display";
import type { SectionDetailCopy } from "@/features/section-detail/lib/section-detail-controller-types";
import { formatMessage } from "@/shared/lib/format-message";
import type { SectionCalendarEvent } from "../lib/section-detail-calendar-events";

let {
  locale,
  sectionCalendarEvents,
  teachers,
  roomMapCopy,
  sectionCopy,
}: {
  locale: string;
  sectionCalendarEvents: SectionCalendarEvent[];
  teachers: { id: string | number }[];
  roomMapCopy: RoomMapCopy;
  sectionCopy: SectionDetailCopy["sectionDetail"];
} = $props();

const rows = $derived(sectionLessonRows(sectionCalendarEvents));
const sectionTeachers = $derived(new Set(teachers.map(({ id }) => id)));
</script>

{#if rows.length}
  <Table class="max-sm:[&_td]:px-1 max-sm:[&_th]:px-1 max-sm:[&_th]:whitespace-normal" containerLabel={sectionCopy.lecture}>
    <caption class="sr-only">{sectionCopy.lecture}</caption>
    <thead>
      <tr>
        <th scope="col">{sectionCopy.week}</th>
        <th scope="col">{sectionCopy.lecture}</th>
        <th scope="col">{sectionCopy.scheduleDateTime}</th>
        <th scope="col">{sectionCopy.location}</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row, index (row.event.id)}
        <tr id={row.event.id} class="scroll-mt-4">
          {#if row.weekSpan}
            <td rowspan={row.weekSpan} class="tabular-nums">{row.week || "—"}</td>
          {/if}
          <td>
            <div class="flex flex-col items-start sm:flex-row sm:items-baseline sm:gap-x-2">
              <span class="grid shrink-0 whitespace-nowrap tabular-nums">
                <span class="invisible col-start-1 row-start-1 hidden sm:block" aria-hidden="true">{formatMessage(sectionCopy.lectureNumber, { num: String(rows.length) })}</span>
                <span class="col-start-1 row-start-1">{formatMessage(sectionCopy.lectureNumber, { num: String(index + 1) })}</span>
              </span>
              {#if row.event.teachers.length && (row.event.teachers.length !== sectionTeachers.size || row.event.teachers.some(({ id }) => !sectionTeachers.has(id)))}
              <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                {#each row.event.teachers as teacher (teacher.id)}
                  <a class="min-h-6 min-w-6 leading-6 text-muted-foreground" class:whitespace-nowrap={teacher.name.length <= 4} href={`/catalog/teachers/${teacher.id}`}><TeacherIcon aria-hidden="true" class="me-1 inline size-4 shrink-0 align-[-0.125em]" />{teacher.name}</a>
                {/each}
              </div>
              {/if}
            </div>
          </td>
          {#if row.timeSpan}
            <td rowspan={row.timeSpan} class="tabular-nums">
              <div class="flex flex-wrap gap-x-2">
                <span class="whitespace-nowrap">{row.event.dateKey || sectionCopy.dateTBD}</span><span class="whitespace-nowrap">{row.time}</span>
              </div>
            </td>
          {/if}
          <td class="text-foreground">
            {#if row.event.roomCodes?.length}
              {#each row.event.roomCodes as room (room)}
                <RoomMapPreview tableCell {locale} code={room} label={row.event.roomCodes.length === 1 ? row.event.location : room} copy={roomMapCopy} />
              {/each}
            {:else if row.event.place}
              <PlaceLink target={row.event.place} label={row.event.location} />
            {:else}
              {row.event.location}
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </Table>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.calendarEmpty} />
{/if}
