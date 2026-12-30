<script lang="ts">
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import { onMount } from "svelte";
import ActiveFilters from "#lib/components/ActiveFilters.svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import TableColumnHeader from "#lib/components/TableColumnHeader.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import { roomDestination } from "@/features/campus-map/room-destination";
import { roomCodeFromLocation } from "@/features/rooms/lib/room-code";
import { splitRoomLabels } from "@/features/rooms/lib/room-map-types";
import {
  type ExamDisplayRow,
  examDisplayRow,
} from "@/features/workspace/lib/exam-display";
import { flattenExamRows } from "@/features/workspace/lib/exam-rows";
import type {
  SignedWorkspaceData,
  WorkspaceSubscribedSection,
} from "@/features/workspace/lib/workspace-controller-types";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import { savedSectionsPath } from "@/lib/navigation/directory";
import { tableFilterValues } from "@/lib/table-filters";
import {
  withoutWorkspaceFilter,
  workspaceFilterChips,
} from "../lib/workspace-filter-state";
import {
  examTableFields,
  filterWorkspaceTable,
} from "../lib/workspace-task-table-filters";
import ExamsCardsView from "./ExamsCardsView.svelte";
import ExamsListView from "./ExamsListView.svelte";
import WorkspaceNoSubscriptionsState from "./WorkspaceNoSubscriptionsState.svelte";

let {
  signedData,
  view,
}: {
  signedData: SignedWorkspaceData<"exams">;
  view: "cards" | "list";
} = $props();

const { copy } = $derived(signedData);
const {
  workspace: workspaceCopy,
  subscriptions: subscriptionsCopy,
  sectionDetail: sectionCopy,
} = $derived(copy);
const examRows = $derived(
  signedData.subscriptions
    ? flattenExamRows<WorkspaceSubscribedSection>(
        signedData.subscriptions,
        signedData.referenceNow,
        workspaceCopy.notAvailable,
      )
    : [],
);
const fields = $derived(examTableFields(copy, examRows));

const defaultCompletion = "incomplete,undated";
let applied = $state<Record<string, string>>({ completion: defaultCompletion });
let draft = $state<Record<string, string>>({ completion: defaultCompletion });
let expanded = $state(false);
let ready = $state(false);
onMount(() => {
  ready = true;
});
const filteredExamRows = $derived(
  filterWorkspaceTable(examRows, fields, applied),
);

function patchDraft(patch: Record<string, string>) {
  draft = { ...draft, ...patch };
}
function applyFilters(event: SubmitEvent) {
  event.preventDefault();
  applied = { ...draft };
  expanded = false;
}

function removeFilter(name: string) {
  draft = withoutWorkspaceFilter(draft, name);
  applied = withoutWorkspaceFilter(applied, name);
}

function clearExamFilter() {
  draft = {};
  applied = {};
}

const active = $derived(
  workspaceFilterChips(fields, applied, copy.common, removeFilter),
);
const defaultFilter = $derived(
  active.length === 1 &&
    tableFilterValues(applied.completion).sort().join(",") ===
      defaultCompletion,
);
const showClearExamFilter = $derived(
  !defaultFilter && active.length > 0 && examRows.length > 0,
);
const columns = $derived({
  course: { names: ["course"], label: subscriptionsCopy.courseName },
  section: { names: ["section", "semester"], label: subscriptionsCopy.section },
  date: { names: ["examDate", "completion"], label: sectionCopy.examDate },
  time: {
    names: ["startTime", "endTime", "examMode"],
    label: sectionCopy.examTime,
  },
  rooms: { names: ["rooms"], label: sectionCopy.room },
});
const exams = $derived(
  filteredExamRows.map((exam) => examDisplayRow(exam, signedData)),
);
</script>

{#snippet roomLinks(value: ExamDisplayRow["rooms"], date: ExamDisplayRow["date"])}
  {#if value}
    <span class="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-1 gap-y-0.5 align-middle">
      {#each splitRoomLabels(value) as room (room)}
        {@const code = roomCodeFromLocation(room)}
        {#if code}
          <PlaceLink target={roomDestination(code, date)} label={room} />
        {:else}
          <span>{room}</span>
        {/if}
      {/each}
    </span>
  {:else}{sectionCopy.roomTbd}{/if}
{/snippet}

{#snippet empty()}
  <CollectionEmpty variant="filter-clear"
    title={examRows.length ? workspaceCopy.nav.exams.filterEmpty : workspaceCopy.nav.exams.empty}
    description={examRows.length ? workspaceCopy.nav.exams.filterEmptyDescription : workspaceCopy.nav.exams.emptyDescription}
    clearFilterLabel={workspaceCopy.nav.exams.clearFilter}
    onClearFilter={showClearExamFilter ? clearExamFilter : undefined}
  />
{/snippet}

{#snippet columnFilter(names: string[], label: string, prefix: string)}
  {@const group = fields.filter((field) => names.includes(field.name))}
  <TableColumnHeader {label} disabled={!ready} active={group.some((field) => Boolean(applied[field.name]))}>
    <TableFilterFields
      fields={group}
      values={draft}
      onchange={patchDraft}
      labels={copy.common.tableFilters}
      idPrefix={`${prefix}-exam-${names[0]}`}
      formId="exam-table-filters"
    />
  </TableColumnHeader>
{/snippet}

<section class="grid gap-4">
  {#if !hasWorkspaceSubscriptions(signedData)}
    <WorkspaceNoSubscriptionsState
      title={workspaceCopy.nav.exams.noSubscriptionsTitle}
      description={copy.setup.help}
      actions={[
        { href: savedSectionsPath+"#bulk-exams", label: copy.setup.bulk },
        { href: "/catalog/sections", label: copy.setup.sections, variant: "outline" },
      ]}
    />
  {:else}
    <form
      id="exam-table-filters"
      onsubmit={applyFilters}
      class="compact-toolbar flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 md:gap-x-4"
      data-slot="table-filter-apply"
    >
      {#if view === "cards"}
        {@render columnFilter(columns.date.names, columns.date.label, "cards")}
      {/if}
      <Button
        type="button"
        variant="outline"
        disabled={!ready}
        class="max-[22.5rem]:px-3 md:hidden"
        aria-expanded={expanded}
        aria-controls="exam-more-filters"
        onclick={() => { expanded = !expanded; }}
      >
        <SlidersHorizontal data-icon="inline-start" aria-hidden="true" />
        {workspaceCopy.nav.exams.filters}
      </Button>
      <div
        id="exam-more-filters"
        class="order-last w-full flex-wrap items-center gap-x-4 gap-y-1 md:order-none md:flex md:w-auto"
        class:flex={expanded}
        class:hidden={!expanded}
      >
        {#if view === "cards"}
          {#each [columns.course, columns.section, columns.time, columns.rooms] as column (column.names[0])}
            {@render columnFilter(column.names, column.label, "cards")}
          {/each}
        {/if}
        {#each fields.filter((field) => ["examType", "examBatch", "examTakeCount"].includes(field.name)) as field (field.name)}
          {@render columnFilter([field.name], field.label, "extra")}
        {/each}
      </div>
      <Button type="submit" disabled={!ready} class="max-[22.5rem]:px-3 max-md:ml-auto">{copy.common.applyFilters}</Button>
    </form>
    {#if !defaultFilter}
      <ActiveFilters
        items={active}
        ariaLabel={copy.common.taskFilters.applied}
        clearLabel={copy.common.taskFilters.remove}
        disabled={!ready}
      />
    {/if}
    <ResponsiveCollection workspace {view}>
      {#snippet mobile()}
        <ExamsCardsView {exams} {roomLinks} {empty} {sectionCopy} />
      {/snippet}
      {#snippet desktop()}
        <ExamsListView {exams} {roomLinks} {empty} {sectionCopy} {columns} filterControls={columnFilter} />
      {/snippet}
    </ResponsiveCollection>
  {/if}
</section>
