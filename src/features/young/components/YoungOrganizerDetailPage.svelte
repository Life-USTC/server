<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import type {
  YoungEventPage,
  YoungOrganizerSummary,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import YoungEventsPage from "./YoungEventsPage.svelte";
import YoungSubscriptionControl from "./YoungSubscriptionControl.svelte";

type Props = {
  subscriptionState?: {
    subscribed: boolean;
    remindSignup?: boolean;
    remindDeadline?: boolean;
    remindStart?: boolean;
  };
  copy: YoungListPageCopy;
  organizer: YoungOrganizerSummary;
  source: YoungSourceFreshness;
  categories: string[];
  tableFilters: Record<string, string>;
  events: Pick<YoungEventPage, "data">;
  endless: EndlessScrollState;
};

let {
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

<YoungEventsPage  {copy} {categories} {tableFilters} organizers={[]} data={events.data} {source} {endless} organizerScope={organizer.id}>
  {#snippet header()}
    <PageHeader title={organizer.name} eyebrow={youngCopy.organizer} actionsClass="justify-start sm:justify-end">
      {#snippet actions()}
        {#if !organizer.sourceId}
          <YoungSubscriptionControl compact    initialState={subscriptionState} id={organizer.id} kind="organizers" copy={youngCopy.workspace} />
        {/if}
      {/snippet}

    </PageHeader>
  {/snippet}
</YoungEventsPage>
