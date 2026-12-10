<script lang="ts">
import AgendaDate from "#lib/components/calendar/AgendaDate.svelte";
import AgendaEventTitle from "#lib/components/calendar/AgendaEventTitle.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import type { WorkspaceFocusItem } from "@/features/workspace/lib/workspace-agenda";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import OverviewSection from "./OverviewSection.svelte";
export let copy: AppPageCopy["workspace"]["focus"];
export let today: string;
export let locale: string;
export let focus: WorkspaceFocusItem | null;
export let loadingLabel: string | null;
let className = "";

export { className as class };
</script>

<OverviewSection class={className}  title={copy.title}>
  {#if focus}
    <a
      class="-mx-2 grid gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-muted/40"
      href={focus.href}
    >
      <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div  class="min-w-0 record-title"><AgendaEventTitle prefix={focus.typeLabel} title={focus.title} /></div>
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <Badge  variant={focus.status === "urgent" ? "destructive" : "secondary"}>
            {copy[focus.status]}
          </Badge>
          {#if focus.badge}<Badge variant="destructive">{focus.badge}</Badge>{/if}
          {#if !focus.typeLabel}<span>{focus.label}</span>{/if}
          {#if focus.time}
            <span  class="font-medium tabular-nums">{focus.time}</span>
          {/if}
        </div>
      </div>
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 record-meta">
        <span>
          <AgendaDate date={focus.dateKey} {today} {locale} />
        </span>
        {#if focus.detail}
          <p class="min-w-0 break-words" >{focus.detail}</p>
        {/if}
      </div>
    </a>
  {:else if !loadingLabel}
    <p class="text-muted-foreground text-sm">{copy.noUpcoming}</p>
  {/if}
  {#if loadingLabel}
    <p role="status" class="text-muted-foreground text-sm">{loadingLabel}</p>
  {/if}
</OverviewSection>
