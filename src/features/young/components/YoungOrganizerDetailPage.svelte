<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import YoungEventsPage from "./YoungEventsPage.svelte";
import type {
  YoungEventPage,
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import type { AppPageCopy } from "@/lib/shell/page-copy";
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
  categories: string[];
  tableFilters: Record<string, string>;
  events: Pick<YoungEventPage, "data" | "pagination">;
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
  categories,
  tableFilters,
  endless,
}: Props = $props();

const youngCopy = $derived(copy.youngEvents);
</script>

<YoungEventsPage {readOnly} {copy} {categories} {tableFilters} organizers={[]} data={events.data} {source} {endless} organizerScope={organizer.id}>
  {#snippet header()}
    <PageHeader title={organizer.name} eyebrow={youngCopy.organizer} actionsClass="justify-start sm:justify-end" titleClass="text-2xl leading-tight sm:text-3xl">
      {#snippet actions()}
        <YoungSubscriptionControl compact {readOnly} {readOnlyReason} {readOnlyLabel} initialState={subscriptionState} id={organizer.id} kind="organizers" copy={youngCopy.workspace} />
      {/snippet}
      {#snippet belowTitle()}
        <dl class="mt-3 grid grid-cols-[auto_auto_auto_auto] gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-6">
          {#each [[youngCopy.organizerEvents, organizer.totalCount], [youngCopy.activeEvents, organizer.activeCount], [youngCopy.upcomingEvents, organizer.upcomingCount], [youngCopy.historyEvents, organizer.historyCount]] as [label, value]}
            <div class="col-span-2 grid grid-cols-subgrid items-baseline sm:flex sm:gap-2">
              <dt class="text-sm text-muted-foreground">{label}</dt>
              <dd class="text-end font-semibold tabular-nums">{value}</dd>
            </div>
          {/each}
        </dl>
      {/snippet}
    </PageHeader>
  {/snippet}
</YoungEventsPage>
