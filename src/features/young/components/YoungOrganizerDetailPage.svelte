<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type {
  YoungEventPage,
  YoungEventSummary,
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import {
  youngDateRange,
  youngEventStatusLabel,
} from "../lib/young-event-display";
import { youngDetailHref } from "../lib/young-navigation";
import YoungSourceNote from "./YoungSourceNote.svelte";
import YoungSubscriptionControl from "./YoungSubscriptionControl.svelte";

type Props = {
  readOnly?: boolean;
  readOnlyReason?: string;
  readOnlyLabel?: string;
  subscriptionState?: {
    subscribed: boolean;
    remindSignup?: boolean;
    remindDeadline?: boolean;
    remindStart?: boolean;
  };
  copy: AppPageCopy;
  organizer: YoungOrganizerSummary;
  source: YoungSourceFreshness;
  events: YoungEventPage;
  endless: EndlessScrollState;
};

let {
  readOnly = false,
  readOnlyReason = "",
  readOnlyLabel = "",
  subscriptionState,
  copy,
  organizer,
  source,
  events,
  endless,
}: Props = $props();

const youngCopy = $derived(copy.youngEvents);

function formatRange(event: YoungEventSummary) {
  return (
    youngDateRange(event.startAt, event.endAt, youngCopy) ??
    (event.isActive ? youngCopy.unknownTime : youngCopy.unknownValue)
  );
}
</script>

<CollectionPage title={organizer.name} width="content" panel={false} actionsClass="justify-start sm:justify-end" titleClass="text-2xl leading-tight sm:text-3xl">
  {#snippet actions()}
    <YoungSubscriptionControl compact {readOnly} {readOnlyReason} {readOnlyLabel} initialState={subscriptionState} id={organizer.id} kind="organizers" copy={youngCopy.workspace} />
  {/snippet}
  <div class="flex flex-wrap items-center justify-between gap-3">
    <dl class="grid grid-cols-[auto_auto_auto_auto] gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-6">
      {#each [[youngCopy.organizerEvents, organizer.totalCount], [youngCopy.activeEvents, organizer.activeCount], [youngCopy.upcomingEvents, organizer.upcomingCount], [youngCopy.historyEvents, organizer.historyCount]] as [label, value]}
        <div class="col-span-2 grid grid-cols-subgrid items-baseline sm:flex sm:gap-2">
          <dt class="text-sm text-muted-foreground">{label}</dt>
          <dd class="text-end font-semibold tabular-nums">{value}</dd>
        </div>
      {/each}
    </dl>
    <Button href={`/catalog/young-events?organizerId=${encodeURIComponent(organizer.id)}`} variant="link" size="sm">{youngCopy.activitiesTitle}</Button>
  </div>
  <section class="min-w-0">
    {#if events.data.length}
      <table class="w-full table-fixed border-collapse text-start text-sm" aria-label={youngCopy.organizerEvents}>
        <thead class="border-y bg-muted/50 text-xs text-muted-foreground">
          <tr class="[&>th]:px-3 [&>th]:py-2.5 [&>th]:text-start [&>th]:font-medium">
            <th scope="col">{youngCopy.eventName}</th>
            <th scope="col" class="hidden w-[27%] sm:table-cell">{youngCopy.eventTime}</th>
            <th scope="col" class="hidden w-[14%] lg:table-cell">{youngCopy.category}</th>
            <th scope="col" class="w-[26%] sm:w-[17%]">{youngCopy.status}</th>
          </tr>
        </thead>
        <tbody class="divide-y border-b">
          {#each events.data as event (event.youngId)}
            {@const time = formatRange(event)}
            <tr class="align-top hover:bg-muted/30 focus-within:bg-muted/30 [&>td]:px-3 [&>td]:py-3.5">
              <td class="[overflow-wrap:anywhere]">
                <a class="font-medium leading-6 underline-offset-4 hover:text-primary-text hover:underline focus-visible:underline" href={youngDetailHref(event.youngId)}>{event.name}</a>
                <div class="text-xs leading-5 text-muted-foreground sm:hidden">{time}</div>
                {#if event.location || event.isOnline || event.category}
                  <div class="flex flex-wrap gap-x-2 text-xs leading-5 text-muted-foreground">
                    {#if event.category}<span class="lg:hidden">{event.category}</span>{/if}
                    {#if event.location}<span>{event.location}</span>{/if}
                    {#if event.isOnline}<span>{youngCopy.online}</span>{/if}
                  </div>
                {/if}
              </td>
              <td class="hidden leading-6 tabular-nums sm:table-cell">{time}</td>
              <td class="hidden leading-6 text-muted-foreground lg:table-cell">{event.category ?? "—"}</td>
              <td class="leading-6 [overflow-wrap:anywhere]">
                <span class={event.isActive ? "font-medium text-primary-text" : "text-muted-foreground"}>{youngEventStatusLabel(event, youngCopy)}</span>
                {#if event.requiresSignup === false}<div class="text-xs text-muted-foreground">{youngCopy.signupNotRequired}</div>{/if}
                {#if event.sourceMissing}<div class="text-xs text-muted-foreground">{youngCopy.sourceMissing}</div>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if endless.hasMore}<EndlessScroll state={endless} labels={copy.common.endlessScroll} />{/if}
    {:else}
      <EmptyState variant="results" title={youngCopy.noEventsFound} description={youngCopy.organizerDetailDescription} />
    {/if}
  </section>
  <YoungSourceNote labels={youngCopy} {source} />
</CollectionPage>
