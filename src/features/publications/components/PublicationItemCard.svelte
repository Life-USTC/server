<script lang="ts">
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import MapPin from "@lucide/svelte/icons/map-pin";
import Megaphone from "@lucide/svelte/icons/megaphone";
import UsersRound from "@lucide/svelte/icons/users-round";
import ActivityFollow from "@/features/activities/components/ActivityFollow.svelte";
import {
  activityHref,
  noticeActivityId,
} from "@/features/activities/lib/activity";
import { isRegistration } from "@/features/agent/lib/activity-tasks";
import {
  activeDeadline,
  type CampusEntry,
  isClosed,
  isPast,
  periodText,
} from "@/features/agent/lib/timeline";
import { page } from "$app/state";
import { publicationDetailHref } from "../lib/publication-page-navigation";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  item,
  tasks,
  activityId,
  articleId,
  from,
  c,
}: {
  item: CampusEntry;
  tasks: CampusEntry[];
  activityId: string | null;
  articleId: string;
  from: string;
  c: PublicationPageCopy["campus"];
} = $props();

const cardId = $props.id();
let brokenImage = $state<string | null>(null);
const closed = $derived(isClosed(item.state));
const past = $derived(isPast(item.state));
const latest = $derived(item.publicationId !== articleId);
const event = $derived(activityId ? item.youngEvent : null);
const Icon = $derived(
  {
    activity: CalendarDays,
    deadline: CalendarClock,
    service_change: Megaphone,
  }[item.kind],
);
const registration = $derived(tasks.find(isRegistration));
const signup = $derived(
  event?.requiresSignup === false
    ? null
    : (event?.applyEndAt ?? registration?.endsAt),
);
const signupDay = $derived(!event?.applyEndAt && !!registration?.endDay);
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
    : activeDeadline(item)
      ? { ...item, startsAt: null }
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

{#snippet facts()}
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
      <Icon class="size-5 text-muted-foreground" aria-hidden="true" />
    {/if}
  </span>
  <span class="grid min-w-0 flex-1 gap-1">
    <span class="text-xs leading-4 text-muted-foreground">{c.kind[item.kind]}</span>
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
      {#if item.kind !== "activity" && item.audiences.length}
        <span class="inline-flex min-w-0 items-start gap-1">
          <UsersRound class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{item.audiences.join(" · ")}</span>
        </span>
      {/if}
    </span>
    {#if signup}
      <span class="text-sm leading-5 text-muted-foreground"><span class="tabular-nums">{periodText({startsAt:null,endsAt:signup,startDay:false,endDay:signupDay},{...c,until:c.registration})}</span></span>
    {/if}
    {#each tasks.filter(task=>!isRegistration(task)) as task (task.occurrence)}
      <span class="text-sm text-muted-foreground">{task.title} · {periodText({...task,startsAt:null},c)}</span>
    {/each}
  </span>
{/snippet}

<article class="grid min-w-0 rounded-xl border bg-card text-card-foreground [overflow-wrap:anywhere]">
  <div class="flex min-w-0 items-center gap-1 pr-2">
    {#if activityId}
      <a href={activityHref(activityId)} aria-labelledby={`${cardId}-title`} aria-describedby={`${cardId}-facts`}
        class="group flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
        {@render facts()}
        <ChevronRight class="size-4 shrink-0 text-muted-foreground group-hover:text-primary-text" aria-hidden="true" />
      </a>
    {:else}
      <div class="flex min-w-0 flex-1 items-center gap-3 p-3">{@render facts()}</div>
    {/if}
    {#if !closed && !past && (activityId || item.kind !== "activity")}
      <ActivityFollow activityId={activityId ?? noticeActivityId(item.occurrence)} title={`${c.kind[item.kind]} · ${event?.name ?? item.title}`} locale={page.data.locale} compact />
    {/if}
  </div>
  {#if latest}
    <a class="mx-3 border-t py-2 text-sm text-primary-text underline underline-offset-4" href={publicationDetailHref(item.publicationId, from)}>{c.latest}</a>
  {/if}
</article>
