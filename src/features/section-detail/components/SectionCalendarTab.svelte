<script lang="ts">
import TeacherIcon from "@lucide/svelte/icons/user-round";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { RoomMapCopy } from "@/features/rooms/lib/room-map-types";
import { formatMessage } from "@/features/section-detail/lib/display";
import {
  calendarEventLocation,
  calendarEventTime,
  sectionLessonRows,
} from "@/features/section-detail/lib/section-calendar-display";
import type { SectionDetailCopy } from "@/features/section-detail/lib/section-detail-controller-types";
import DayTimeline from "@/lib/components/calendar/DayTimeline.svelte";
import { addCampusDays, formatCampusDate } from "@/lib/time/campus-date";
import type { SectionCalendarEvent } from "./section-calendar-tab-types";
export let locale = "";

export let sectionCalendarEvents: SectionCalendarEvent[];
export let roomMapCopy: RoomMapCopy;
export let sectionCopy: SectionDetailCopy["sectionDetail"];
export let today: string;
$: upcoming = upcomingClassDays(sectionCalendarEvents, today);

function upcomingClassDays(events: SectionCalendarEvent[], date: string) {
  const end = addCampusDays(date, 7);
  const days = new Map<string, SectionCalendarEvent[]>();
  for (const event of events) {
    if (
      event.kind !== "class" ||
      !event.dateKey ||
      event.dateKey < date ||
      event.dateKey >= end
    )
      continue;
    const day = days.get(event.dateKey);
    if (day) day.push(event);
    else days.set(event.dateKey, [event]);
  }
  return [...days];
}
$: rows = sectionLessonRows(sectionCalendarEvents, sectionCopy.week);
</script>

{#if upcoming.length}
  <section class="grid gap-2">
    <h3 class="text-sm font-semibold">{sectionCopy.weeklySchedule}</h3>
    {#each upcoming as [date, events] (date)}
      <section class="border-t pt-2">
        <h4 class="record-meta">{formatCampusDate(date, "", locale, { month: "short", day: "numeric", weekday: "short" })}</h4>
        <DayTimeline {locale} emptyLabel="" items={events.map(event => ({
          key: event.id,
          title: event.title,
          href: `#${event.id}`,
          meta: calendarEventTime(event, "—"),
          place: calendarEventLocation(event, "—"),
          tone: "primary",
        }))} />
      </section>
    {/each}
  </section>
{/if}
{#if rows.length}
  <Table class="max-sm:[&_td]:px-1 max-sm:[&_th]:px-1 max-sm:[&_th]:whitespace-normal" containerLabel={sectionCopy.lecture} >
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
              <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                {#each row.event.teachers ?? [] as teacher (teacher.id)}
                  <a class="min-h-6 min-w-6 leading-6 text-muted-foreground" class:whitespace-nowrap={teacher.name.length <= 4} href={`/catalog/teachers/${teacher.id}`}><TeacherIcon aria-hidden="true" class="me-1 inline size-4 shrink-0 align-[-0.125em]" />{teacher.name}</a>
                {/each}
              </div>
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
                <RoomMapPreview tableCell  {locale} code={room} label={row.event.roomCodes.length === 1 ? calendarEventLocation(row.event, room) : room} copy={roomMapCopy} />
              {/each}
            {:else}
              {calendarEventLocation(row.event, "—")}
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </Table>
{:else}
  <CollectionEmpty variant="quiet" description={sectionCopy.calendarEmpty} />
{/if}
