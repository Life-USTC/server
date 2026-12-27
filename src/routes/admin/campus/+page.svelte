<script lang="ts">
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import FileText from "@lucide/svelte/icons/file-text";
import MapPin from "@lucide/svelte/icons/map-pin";
import Settings2 from "@lucide/svelte/icons/settings-2";
import PageHeader from "#lib/components/PageHeader.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import {
  activityHref,
  entryActivityId,
} from "@/features/activities/lib/activity";
import AdminWorkspace from "@/features/admin/components/AdminWorkspace.svelte";
import { periodText } from "@/features/agent/lib/timeline";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
const c = $derived(data.copy);
const campus = $derived(data.campus);
const control = $derived(data.control);
const views = ["links", "activities", "notices"] as const;
const pages = $derived(Math.ceil(data.total / data.limit));
let settingsOpen = $state(false);
</script>

<svelte:head><title>{c.title} - Life@USTC</title></svelte:head>

<AdminWorkspace>
  {#snippet header()}
    <PageHeader title={c.title} inlineActions actionsClass="w-auto" class="mx-auto w-full max-w-4xl">
      {#snippet actions()}
        <Button variant="ghost" size="icon" aria-label={c.settings} title={c.settings}
          aria-expanded={settingsOpen} onclick={()=>settingsOpen=!settingsOpen}>
          <Settings2 class="size-4 text-muted-foreground" aria-hidden="true" />
        </Button>
      {/snippet}
    </PageHeader>
  {/snippet}

  <div class="mx-auto grid w-full min-w-0 max-w-4xl grid-cols-1 gap-4 wrap-anywhere">
    {#if form}
      <p role="status" class="text-sm" class:text-destructive-text={!form.saved}>
        {form.saved ? c.saved : c.conflict}
      </p>
    {/if}
    {#if settingsOpen}
      <section class="grid gap-3 rounded-xl border p-4">
        <h2 class="font-semibold">{c.settings} · {control.active ? c.active : c.paused}</h2>
        <p class="text-sm text-muted-foreground">{control.configured ? c.hint : c.unconfigured}</p>
        <div class="flex flex-wrap items-end gap-3">
          <form method="POST" class="flex min-w-0 flex-wrap items-end gap-3 text-sm">
            <input type="hidden" name="operation" value="start"/>
            <label class="grid gap-1">{c.daily}<Input type="number" required name="dailyLimit" min="1" max="10000" value={control.dailyLimit}/></label>
            <label class="grid gap-1">{c.days}<Input type="number" required name="archiveDays" min="0" max="36500" value={control.archiveDays}/></label>
            <Button type="submit" disabled={!control.configured}>{control.active ? c.save : c.start}</Button>
          </form>
          {#if control.active}
            <form method="POST">
              <Button variant="outline" type="submit" name="operation" value="pause">{c.pause}</Button>
            </form>
          {/if}
        </div>
      </section>
    {/if}

    <div class="flex flex-wrap items-center justify-between gap-x-4 border-b">
      <nav class="flex min-w-0 gap-4 text-sm font-medium sm:gap-7" aria-label={c.title}>
        {#each views as view (view)}
          <a href={`?view=${view}`} aria-current={data.view === view ? "page" : undefined}
            class="flex items-center gap-1.5 border-b-2 border-transparent py-3 text-muted-foreground hover:text-foreground aria-[current=page]:border-primary-text aria-[current=page]:text-primary-text">
            {c.views[view]} <span class="text-xs tabular-nums">{data.counts[view]}</span>
          </a>
        {/each}
      </nav>
      {#if data.view === "links" && data.total}
        <span class="hidden text-xs text-muted-foreground sm:inline">{c.events.replace("{count}",String(data.total))}</span>
      {/if}
    </div>

    <ul class="-mt-4 min-w-0 divide-y">
      {#each data.rows as row (row.id)}
        {@const activityId = row.kind === "activity" ? entryActivityId({occurrence: row.id, youngId: row.youngId}) : null}
        <li class="grid min-w-0 grid-cols-1 gap-2 py-5">
          <h2 class="record-title text-base leading-6 text-pretty md:text-lg">
            {#if activityId}
              <a class="underline-offset-4 hover:text-primary-text hover:underline" href={activityHref(activityId)}>{row.title}</a>
            {:else}
              {row.title}
            {/if}
          </h2>
          <div class="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1.5 text-sm leading-5 text-muted-foreground">
            {#if row.kind !== "activity"}<span>{campus.kind[row.kind]}</span>{/if}
            {#if row.change !== "announcement"}
              <span class="font-medium" class:text-destructive-text={row.change === "cancelled"}>
                {row.change === "update" ? campus.changed : campus.state[row.change]}
              </span>
            {/if}
            {#if row.startsAt || row.endsAt}
              <span class="inline-flex items-start gap-1.5 tabular-nums">
                <CalendarDays class="mt-0.5 size-3.5 shrink-0" aria-hidden="true"/>
                {periodText(row,campus)}
              </span>
            {/if}
            {#if row.locations.length}
              <span class="inline-flex min-w-0 items-start gap-1.5">
                <MapPin class="mt-0.5 size-3.5 shrink-0" aria-hidden="true"/>
                <span class="min-w-0">{row.locations.join(" · ")}</span>
              </span>
            {/if}
          </div>
          <ul class="mt-1 grid min-w-0 grid-cols-1 gap-1 border-l-2 ps-3">
            {#each row.sources as source (source.id)}
              <li class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1">
                <a href={publicationDetailHref(source.id, null, source.publicationType)} class="inline-flex min-w-0 items-start gap-1.5 text-sm leading-5 text-primary-text underline-offset-4 hover:underline">
                  <FileText class="mt-0.5 size-3.5 shrink-0" aria-hidden="true"/>
                  <span>{source.title}</span>
                </a>
                <span class="ps-5 text-xs leading-5 text-muted-foreground tabular-nums sm:ps-0">
                  {source.source}{#if source.publishedAt} · {formatShanghaiDate(source.publishedAt)}{/if}
                </span>
              </li>
            {/each}
          </ul>
        </li>
      {:else}
        <li class="py-12 text-center text-sm text-muted-foreground">{c.empty}</li>
      {/each}
    </ul>

    {#if pages>1}
      <div class="flex items-center justify-center gap-3 text-sm">
        {#if data.page>1}<Button size="sm" variant="outline" href={`?view=${data.view}&page=${data.page-1}`}>{campus.previous}</Button>{/if}
        <span class="tabular-nums">{data.page} / {pages}</span>
        {#if data.page<pages}<Button size="sm" variant="outline" href={`?view=${data.view}&page=${data.page+1}`}>{campus.next}</Button>{/if}
      </div>
    {/if}
  </div>
</AdminWorkspace>
