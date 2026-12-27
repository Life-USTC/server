<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import GraduationCap from "@lucide/svelte/icons/graduation-cap";
import MapPin from "@lucide/svelte/icons/map-pin";
import Users from "@lucide/svelte/icons/users";
import { periodText } from "@/features/agent/lib/timeline";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import type { getMessages } from "@/i18n/messages.server";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";
import type { Activity } from "../lib/activity";

interface Props {
  activity: Activity;
  labels: ReturnType<typeof getMessages>["campusUpdates"];
  locale: string;
}
let { activity, labels, locale }: Props = $props();
const zh = $derived(locale === "zh-cn");
const people = $derived(activity.organizer || activity.audiences.join(" · "));
</script>

<div class="grid min-w-0 gap-5 text-sm [overflow-wrap:anywhere]">
  <div class="grid min-w-0 gap-2.5 leading-relaxed">
    <div class="flex items-start gap-3 tabular-nums">
      <CalendarDays class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true"/>
      <span>{periodText(activity,labels)}</span>
    </div>
    {#if activity.source === "young" && activity.applyEndAt && activity.state === "upcoming"}
      <div class="flex items-start gap-3 tabular-nums">
        <CalendarClock class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true"/>
        <span>{zh ? "报名截止" : "Registration closes"} {formatShanghaiDate(activity.applyEndAt)} {formatShanghaiTime(activity.applyEndAt)}</span>
      </div>
    {/if}
    {#if activity.locations.length}
      <div class="flex items-start gap-3">
        <MapPin class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true"/>
        <span>{activity.locations.join(" · ")}</span>
      </div>
    {/if}
    {#if people}
      <div class="flex items-start gap-3">
        <Users class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true"/>
        <span>{people}</span>
      </div>
    {/if}
    {#if activity.source==="young" && activity.hours!=null && activity.hours>0}
      <div class="flex items-start gap-3">
        <GraduationCap class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true"/>
        <span>{activity.hours} {zh?"二课学时":"Second Classroom hours"}</span>
      </div>
    {/if}
  </div>
  {#if activity.summary || activity.action}
    <div class="grid gap-2 leading-7">
      {#if activity.summary}<p>{activity.summary}</p>{/if}
      {#if activity.action && !activity.summary?.includes(activity.action)}<p>{activity.action}</p>{/if}
    </div>
  {/if}
  {#if activity.publications.length}
    <section class="grid gap-1 border-t pt-4">
      <h2 class="mb-1 text-xs font-medium text-muted-foreground">{zh?"相关新闻与公告":"Related news and notices"}</h2>
      {#each activity.publications as source (source.id)}
        <a class="group flex min-w-0 items-center justify-between gap-3 py-1.5" href={publicationDetailHref(source.id,undefined,source.publicationType)}>
          <span class="grid min-w-0 gap-1">
            <span class="font-medium text-primary-text underline-offset-4 group-hover:underline">{source.title}</span>
            <span class="text-xs text-muted-foreground">{source.source}{#if source.publishedAt} · {formatShanghaiDate(source.publishedAt)}{/if}</span>
          </span>
          <ArrowUpRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </a>
      {/each}
    </section>
  {/if}
</div>
