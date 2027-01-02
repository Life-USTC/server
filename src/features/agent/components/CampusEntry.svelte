<script lang="ts">
import BellPlus from "@lucide/svelte/icons/bell-plus";
import MapPin from "@lucide/svelte/icons/map-pin";
import UsersRound from "@lucide/svelte/icons/users-round";
import { Button } from "#lib/components/ui/button/index.js";
import {
  activityHref,
  entryActivityId,
} from "@/features/activities/lib/activity";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import type { getMessages } from "@/i18n/messages.server";
import {
  activeDeadline,
  type CampusEntry,
  isClosed,
  isPast,
  periodText,
} from "../lib/timeline";

let {
  item,
  c,
  from,
  articleId,
  showTitle = true,
}: {
  item: CampusEntry;
  c: ReturnType<typeof getMessages>["campusUpdates"];
  from: string;
  articleId?: string;
  showTitle?: boolean;
} = $props();
const descriptionId = $props.id();
const href = $derived(publicationDetailHref(item.publicationId, from));
const activityId = $derived(
  item.kind === "activity" ? entryActivityId(item) : null,
);
const latest = $derived(articleId && articleId !== item.publicationId);
const closed = $derived(isClosed(item.state));
const past = $derived(isPast(item.state));
// Once applications are open, the next useful date is the deadline.
// The source excerpt retains the full application window.
const period = $derived(
  activeDeadline(item) ? { ...item, startsAt: null } : item,
);
</script>

<article class="flex min-w-0 items-start justify-between gap-3 text-sm [overflow-wrap:anywhere]">
  <div id={descriptionId} class="grid min-w-0 gap-1.5">
    {#if showTitle}
      <h2 class="record-title text-base leading-6 text-pretty md:text-lg md:leading-7">
        {#if articleId}
          {item.title}
        {:else}
          <a class="underline-offset-4 hover:underline" href={activityId ? activityHref(activityId) : href}>{item.title}</a>
        {/if}
      </h2>
    {/if}
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
      {#if closed || past || item.state === "undated"}
        <span class={["font-medium", item.state === "cancelled" ? "text-destructive-text" : "text-muted-foreground"]}>
          {c.state[item.state]}
        </span>
      {:else if item.change === "update"}
        <span class="font-medium text-primary-text">{c.changed}</span>
      {/if}
      {#if !closed && item.state !== "undated"}
        <span class="tabular-nums" class:text-muted-foreground={past}>{periodText(period, c)}</span>
      {/if}
      {#if item.locations.length}
        <span class="inline-flex min-w-0 items-baseline gap-1 text-muted-foreground">
          <MapPin aria-hidden="true" class="size-3.5 shrink-0 self-start mt-0.5" />
          <span>{item.locations.join(" · ")}</span>
        </span>
      {/if}
      {#if showTitle && item.audiences.length}
        <span class="inline-flex min-w-0 items-baseline gap-1 text-muted-foreground">
          <UsersRound aria-hidden="true" class="mt-0.5 size-3.5 shrink-0 self-start" />
          <span>{item.audiences.join(" · ")}</span>
        </span>
      {/if}
      {#if latest}
        <a class="text-primary-text underline underline-offset-4" {href}>{c.latest}</a>
      {/if}
      {#if activityId && !articleId}
        <a class="text-primary-text hover:underline" {href}>{c.source}</a>
      {/if}
    </div>
  </div>
  {#if item.kind !== "activity" && !closed && !past}
    <Button
      variant="ghost"
      class="text-primary-text max-sm:px-0"
      href={`/workspace/campus?occurrence=${encodeURIComponent(item.occurrence)}`}
      title={c.follow}
      aria-describedby={descriptionId}
    >
      <BellPlus aria-hidden="true" class="size-5 sm:size-4" /><span class="max-sm:sr-only">{c.follow}</span>
    </Button>
  {/if}
</article>
