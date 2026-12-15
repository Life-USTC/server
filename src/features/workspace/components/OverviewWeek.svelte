<script lang="ts">
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import {
  type homeSchedule,
  homeWeek,
} from "@/features/workspace/lib/home-schedule";
import { WORKSPACE_OVERVIEW_PREVIEW_LIMIT } from "@/features/workspace/lib/overview-preview";
import type { OverviewStackItem } from "@/features/workspace/lib/overview-stack";
import type { WorkspaceFocusItem } from "@/features/workspace/lib/workspace-agenda";
import type {
  HomeLayoutLabels,
  HomeViewerData,
} from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { formatCampusDate } from "@/lib/time/campus-date";

let {
  signedData,
  labels,
  schedule,
  ready,
}: {
  signedData: HomeViewerData;
  labels: HomeLayoutLabels;
  schedule: ReturnType<typeof homeSchedule>;
  ready: boolean;
} = $props();

const copy = $derived(signedData.copy);
const focus = $derived(schedule.focus);
const stack = $derived(homeWeek(signedData, schedule));
const hasItems = $derived(
  Boolean(focus || stack.urgency.length || stack.upcoming.length),
);
const bands = ["urgency", "upcoming"] as const;
const tabs = ["homeworks", "todos", "exams"] as const;
let expanded = $state(false);

function dateLabel(key: string) {
  if (key === schedule.todayKey) return copy.workspace.todayAction;
  return formatCampusDate(key, key, signedData.locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year:
      key.slice(0, 4) !== schedule.todayKey.slice(0, 4) ? "numeric" : undefined,
  });
}
</script>

{#snippet row(item: OverviewStackItem | WorkspaceFocusItem)}
  {@const time = "time" in item ? item.time : item.meta}
  {@const overdue = schedule.overdue.has(item.key)}
  <a
    href={item.href}
    data-overview-item={item.key}
    class="-mx-2 grid min-w-0 gap-1 rounded-lg px-2 py-2 hover:bg-muted/50"
  >
    <span class="record-title wrap-anywhere">
      <AgendaEventTitle prefix={item.typeLabel ?? item.label} title={item.title} badge={item.badge} />
      {#if overdue}
        <Badge class="ms-1 align-middle" variant="status-overdue">{copy.homeworks.overdueLabel}</Badge>
      {/if}
    </span>
    <span class="record-meta flex min-w-0 flex-wrap items-baseline gap-x-2">
      <time datetime={item.dateKey}>{dateLabel(item.dateKey)}</time>
      {#if time}<span class="font-medium text-foreground tabular-nums">{time}</span>{/if}
      {#if item.detail}<span class="min-w-0 wrap-anywhere">{item.detail}</span>{/if}
    </span>
  </a>
{/snippet}

{#if hasItems}
  <div class="grid min-w-0 gap-4 pt-2 @3xl/home-card:grid-cols-2 @3xl/home-card:gap-x-8">
    {#if focus}
      <section class="col-span-full min-w-0" data-overview-section="focus">
        <h3 class="text-sm font-medium text-primary-text">
          {schedule.overdue.has(focus.key) ? copy.workspace.focus.title : copy.workspace.focus[focus.status]}
        </h3>
        {@render row(focus)}
      </section>
    {/if}
    {#each bands as name (name)}
      {@const items = stack[name]}
      {@const title = copy.workspace.stack[name]}
      {@const collapsible = name === "urgency" && items.length > WORKSPACE_OVERVIEW_PREVIEW_LIMIT}
      {#if items.length}
        <section
          class={["min-w-0", (!stack.urgency.length || !stack.upcoming.length) && "col-span-full"]}
          data-overview-section={name}
        >
          <h3 class="section-heading">{title}</h3>
          <ol class="divide-y">
            {#each collapsible && !expanded ? items.slice(0, WORKSPACE_OVERVIEW_PREVIEW_LIMIT) : items as item (item.key)}
              <li>{@render row(item)}</li>
            {/each}
          </ol>
          {#if collapsible}
            <Button class="min-h-11 px-0 md:min-h-8" variant="link" aria-expanded={expanded} onclick={() => expanded = !expanded}>
              {expanded ? labels.less : labels.more.replace("{count}", String(items.length))}
            </Button>
          {/if}
        </section>
      {/if}
    {/each}
    <nav aria-label={copy.workspace.viewAll} class="col-span-full flex flex-wrap items-center gap-x-4 border-t pt-1">
      {#each tabs as tab (tab)}
        <Button href={workspaceTabHref(tab)} variant="link" class="min-h-11 px-0 md:min-h-8">{copy.workspace.nav[tab].title}</Button>
      {/each}
    </nav>
  </div>
{:else if ready}
  <p class="record-meta">{copy.workspace.focus.noUpcoming}</p>
{/if}
