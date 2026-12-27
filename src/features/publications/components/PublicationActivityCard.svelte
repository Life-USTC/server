<script lang="ts">
import BellPlus from "@lucide/svelte/icons/bell-plus";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import MapPin from "@lucide/svelte/icons/map-pin";
import { Button } from "#lib/components/ui/button/index.js";
import {
  type CampusEntry,
  isClosed,
  isPast,
  periodText,
} from "@/features/agent/lib/timeline";
import { youngDetailHref } from "@/features/young/lib/young-navigation";
import { publicationDetailHref } from "../lib/publication-page-navigation";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  item,
  event,
  youngId,
  articleId,
  from,
  c,
}: {
  item: CampusEntry;
  event: NonNullable<CampusEntry["youngEvent"]>;
  youngId: string;
  articleId: string;
  from: string;
  c: PublicationPageCopy["campus"];
} = $props();

const cardId = $props.id();
let brokenImage = $state<string | null>(null);
const closed = $derived(isClosed(item.state));
const past = $derived(isPast(item.state));
const latest = $derived(item.publicationId !== articleId);
const period = $derived(
  item.change === "announcement"
    ? {
        startsAt: event.startAt,
        endsAt: event.endAt,
        startDay: false,
        endDay: false,
      }
    : item,
);
const location = $derived(
  item.change === "announcement" ? event.location : item.locations.join(" · "),
);

function markBrokenImage(e: Event & { currentTarget: Element }) {
  brokenImage = e.currentTarget.getAttribute("src");
}
</script>

<article class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center rounded-xl border bg-card text-card-foreground [overflow-wrap:anywhere]">
  <a
    href={youngDetailHref(youngId)}
    aria-labelledby={`${cardId}-title ${cardId}-label`}
    class="group flex min-w-0 items-center gap-2 rounded-xl py-3 ps-3 pe-1 sm:gap-3 sm:pe-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    class:col-span-2={closed || past}
  >
    <span class="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted sm:size-16">
      {#if event.imageUrl && event.imageUrl !== brokenImage}
        <img
          src={event.imageUrl}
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
      <span id={`${cardId}-label`} class="text-xs leading-4 text-muted-foreground">{c.young}</span>
      <span id={`${cardId}-title`} class="record-title text-sm leading-5 group-hover:underline group-hover:underline-offset-4 sm:text-base">{event.name}</span>
      <span class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-5 text-muted-foreground">
        {#if closed || past}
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
    <ChevronRight class="hidden size-4 shrink-0 text-muted-foreground group-hover:text-primary-text sm:block" aria-hidden="true" />
  </a>
  {#if !closed && !past}
    <Button
      variant="ghost"
      size="icon"
      class="me-1 min-h-11 min-w-11 text-primary-text sm:me-2"
      href={`/workspace/campus?occurrence=${encodeURIComponent(item.occurrence)}`}
      aria-label={c.follow}
      aria-describedby={`${cardId}-title`}
      title={c.follow}
    >
      <BellPlus class="size-4" aria-hidden="true" />
    </Button>
  {/if}
  {#if latest}
    <a class="col-span-2 mx-3 border-t py-2 text-sm text-primary-text underline underline-offset-4" href={publicationDetailHref(item.publicationId, from)}>{c.latest}</a>
  {/if}
</article>
