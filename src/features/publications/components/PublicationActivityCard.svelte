<script lang="ts">
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import MapPin from "@lucide/svelte/icons/map-pin";
import { activityHref } from "@/features/activities/lib/activity";
import {
  type CampusEntry,
  isClosed,
  isPast,
  periodText,
} from "@/features/agent/lib/timeline";
import { publicationDetailHref } from "../lib/publication-page-navigation";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  item,
  activityId,
  articleId,
  from,
  c,
}: {
  item: CampusEntry;
  activityId: string;
  articleId: string;
  from: string;
  c: PublicationPageCopy["campus"];
} = $props();

const cardId = $props.id();
let brokenImage = $state<string | null>(null);
const closed = $derived(isClosed(item.state));
const past = $derived(isPast(item.state));
const latest = $derived(item.publicationId !== articleId);
const event = $derived(item.youngEvent);
const officialSchedule = $derived(
  item.change === "announcement" ? event : null,
);
const period = $derived(
  officialSchedule
    ? {
        startsAt: officialSchedule.startAt,
        endsAt: officialSchedule.endAt,
        startDay: false,
        endDay: false,
      }
    : item,
);
const location = $derived(
  officialSchedule?.location ?? item.locations.join(" · "),
);
const image = $derived(event?.imageUrl);

function markBrokenImage(e: Event & { currentTarget: Element }) {
  brokenImage = e.currentTarget.getAttribute("src");
}
</script>

<article class="grid min-w-0 rounded-xl border bg-card text-card-foreground [overflow-wrap:anywhere]">
  <a
    href={activityHref(activityId)}
    aria-labelledby={`${cardId}-title`}
    aria-describedby={`${cardId}-facts`}
    class="group flex min-w-0 items-center gap-3 rounded-xl p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
  >
    <span class="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted sm:size-16">
      {#if image && image !== brokenImage}
        <img
          src={image}
          alt=""
          class="size-full object-cover"
          width="64"
          height="64"
          decoding="async"
          onerror={markBrokenImage}
        />
      {:else}
        <CalendarDays class="size-5 text-muted-foreground" aria-hidden="true" />
      {/if}
    </span>
    <span class="grid min-w-0 flex-1 gap-1">
      <span class="text-xs leading-4 text-muted-foreground">{c.kind.activity}</span>
      <span id={`${cardId}-title`} class="record-title text-sm leading-5 group-hover:underline group-hover:underline-offset-4 sm:text-base">{event?.name ?? item.title}</span>
      <span id={`${cardId}-facts`} class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-5 text-muted-foreground">
        {#if closed || past || item.state === "undated"}
          <span class="font-medium" class:text-destructive-text={item.state === "cancelled"}>{c.state[item.state]}</span>
        {:else if item.change === "update"}
          <span class="font-medium text-primary-text">{c.changed}</span>
        {/if}
        {#if !closed && (period.startsAt || period.endsAt)}
          <span class="tabular-nums">{periodText(period, c)}</span>
        {/if}
        {#if location}
          <span class="inline-flex min-w-0 items-start gap-1">
            <MapPin class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span class="min-w-0">{location}</span>
          </span>
        {/if}
      </span>
    </span>
    <ChevronRight class="size-4 shrink-0 text-muted-foreground group-hover:text-primary-text" aria-hidden="true" />
  </a>
  {#if latest}
    <a class="mx-3 border-t py-2 text-sm text-primary-text underline underline-offset-4" href={publicationDetailHref(item.publicationId, from)}>{c.latest}</a>
  {/if}
</article>
