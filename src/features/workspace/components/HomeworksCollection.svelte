<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import { onMount } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import TableRowActions from "#lib/components/TableRowActions.svelte";
import TaskCompletionButton from "#lib/components/TaskCompletionButton.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import HomeworkDescriptionPreview from "@/features/homeworks/components/HomeworkDescriptionPreview.svelte";
import HomeworkPersonalStatus from "@/features/homeworks/components/HomeworkPersonalStatus.svelte";
import { sectionDetailHomeworkPath } from "@/features/section-detail/lib/section-detail-tab";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import type { createHomeworkTabDisplayActions } from "../lib/homeworks-tab-display";
import type {
  WorkspaceHomeworkItem,
  WorkspaceTabCopy,
} from "../lib/workspace-controller-types";

let {
  view,
  locale,
  copy,
  display,
  filteredHomeworkItems,
  hasHomeworkItems,
  showClearFilter,
  onClearFilter,
  homeworkSavingById,
  selectedHomework = $bindable(),
  toggleHomeworkCompletion,
}: {
  view: "cards" | "list";
  locale: string;
  copy: Pick<
    WorkspaceTabCopy<"homeworks">,
    "homeworks" | "myHomeworks" | "common"
  >;
  display: ReturnType<typeof createHomeworkTabDisplayActions>;
  filteredHomeworkItems: WorkspaceHomeworkItem[];
  hasHomeworkItems: boolean;
  showClearFilter: boolean;
  onClearFilter: () => void;
  homeworkSavingById: Record<string, boolean>;
  selectedHomework: WorkspaceHomeworkItem | null;
  toggleHomeworkCompletion: (
    homework: WorkspaceHomeworkItem,
  ) => void | Promise<void>;
} = $props();

const { homeworks: labels, myHomeworks: homeworkCopy } = $derived(copy);
const titleClass =
  "flex min-h-11 min-w-0 max-w-full items-center text-left text-base font-semibold underline-offset-4 hover:underline md:pointer-fine:min-h-8";
let mounted = $state(false);
onMount(() => {
  mounted = true;
});

function detailsHref(homework: WorkspaceHomeworkItem) {
  const jwId = homework.section?.jwId;
  return jwId
    ? sectionDetailHomeworkPath(jwId, { homeworkId: homework.id })
    : undefined;
}

function openDetails(event: MouseEvent, homework: WorkspaceHomeworkItem) {
  if (
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;
  event.preventDefault();
  selectedHomework = homework;
}
</script>

{#snippet actions(homework: WorkspaceHomeworkItem, href: string | undefined)}
  {#if homework.completionRequired !== false}
    <TaskCompletionButton
      iconOnly
      disabled={!mounted}
      completed={Boolean(homework.completion)}
      saving={homeworkSavingById[homework.id]}
      savingLabel={labels.saving}
      label={display.homeworkCompletionActionLabel(homework)}
      onclick={() => void toggleHomeworkCompletion(homework)}
    />
  {/if}
  <TableIconButton
    label={labels.viewDetails}
    variant="outline"
    {href}
    disabled={!href && !mounted}
    data-sveltekit-preload-data={false}
    onclick={(event) => openDetails(event, homework)}
    icon={ArrowUpRight}
  />
{/snippet}

{#snippet emptyState()}
  <CollectionEmpty
    variant="filter-clear"
    title={hasHomeworkItems ? labels.filterEmptyTitle : labels.emptyTitle}
    description={hasHomeworkItems ? labels.filterEmptyDescription : labels.emptyDescription}
    clearFilterLabel={labels.clearFilter}
    onClearFilter={showClearFilter ? onClearFilter : undefined}
  />
{/snippet}

{#snippet attributes(homework: WorkspaceHomeworkItem)}
  {#if homework.isMajor || homework.requiresTeam}
    <div class="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label={copy.common.taskFilters.attributes}>
      {#if homework.isMajor}<Badge variant="outline">{labels.tagMajor}</Badge>{/if}
      {#if homework.requiresTeam}<Badge variant="outline">{labels.tagTeam}</Badge>{/if}
    </div>
  {/if}
{/snippet}

{#snippet personalStatus(homework: WorkspaceHomeworkItem)}
  <div role="group" aria-label={labels.myStatus}>
    <HomeworkPersonalStatus
      completed={Boolean(homework.completion)}
      completionRequired={homework.completionRequired !== false}
      copy={labels}
      relativeLabel={homework.submissionDueAt ? display.homeworkEtaLabel(homework.submissionDueAt) : ""}
      overdue={display.homeworkIsOverdue(homework.submissionDueAt)}
    />
  </div>
{/snippet}

{#snippet title(homework: WorkspaceHomeworkItem, href: string | undefined)}
  {#snippet label()}
    {#if view === "cards"}
      <span class="min-w-0 [overflow-wrap:anywhere]">{homework.title}</span>
    {:else}
      <TruncatedText text={homework.title} lines={2} />
    {/if}
  {/snippet}
  {#if href}
    <a class={titleClass} {href} data-sveltekit-preload-data={false} onclick={(event) => openDetails(event, homework)}>
      {@render label()}
    </a>
  {:else}
    <button class={titleClass} type="button" disabled={!mounted} onclick={(event) => openDetails(event, homework)}>
      {@render label()}
    </button>
  {/if}
{/snippet}

{#snippet section(homework: WorkspaceHomeworkItem)}
  <a class="text-foreground/80 underline-offset-4 hover:underline [overflow-wrap:anywhere]" href={display.homeworkSectionHref(homework)}>
    {homework.section?.courseName ?? homeworkCopy.section}
  </a>
  <span class="text-sm text-muted-foreground">{formatSemesterName(locale, homework.section?.semesterName ?? copy.common.unknown)}</span>
{/snippet}

<ResponsiveCollection workspace {view}>
  {#snippet mobile()}
    {#if filteredHomeworkItems.length > 0}
      <Item.Group class="@container">
        {#each filteredHomeworkItems as homework (homework.id)}
          {@const href = detailsHref(homework)}
          <MobileListCard
            id={`homework-${homework.id}`}
            variant="outline"
            class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 @xl:grid-cols-[minmax(0,1fr)_minmax(15rem,auto)_auto] @xl:gap-x-5 @xl:px-4 @xl:py-3"
          >
            {@render title(homework, href)}
            <Item.Actions class="gap-1 @xl:col-start-3 @xl:row-span-2">
              {@render actions(homework, href)}
            </Item.Actions>
            <div class="col-span-full flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm @xl:col-span-1 @xl:row-start-2">
              {@render section(homework)}
              {@render attributes(homework)}
            </div>
            <div class="col-span-full grid min-w-0 gap-2 pt-1 @xl:col-span-1 @xl:col-start-2 @xl:row-span-2 @xl:row-start-1 @xl:pt-0">
              <span class="tabular-nums">{homeworkCopy.due}: {display.fmtDate(homework.submissionDueAt)}</span>
              {@render personalStatus(homework)}
            </div>
            <HomeworkDescriptionPreview text={homework.descriptionPreview} class="col-span-full" />
          </MobileListCard>
        {/each}
      </Item.Group>
    {:else}
      {@render emptyState()}
    {/if}
  {/snippet}

  {#snippet desktop()}
    <Table class="w-full min-w-0" containerLabel={labels.title}>
      <thead>
        <tr>
          <th class="max-md:min-w-28">{labels.sectionLabel}</th>
          <th class="max-md:min-w-48">{labels.titleLabel}</th>
          <th>{labels.submissionDue}</th>
          <th>{labels.statusLabel}</th>
          <th><span class="sr-only">{labels.markComplete}</span></th>
        </tr>
      </thead>
      <tbody>
        {#each filteredHomeworkItems as homework (homework.id)}
          {@const href = detailsHref(homework)}
          <tr class="group">
            <td><div class="grid gap-1">{@render section(homework)}</div></td>
            <td>
              {@render title(homework, href)}
              <HomeworkDescriptionPreview text={homework.descriptionPreview} />
            </td>
            <td>{display.fmtDate(homework.submissionDueAt)}</td>
            <td>
              <div class="grid min-w-0 gap-1">
                {@render personalStatus(homework)}
                {@render attributes(homework)}
              </div>
            </td>
            <td><TableRowActions>{@render actions(homework, href)}</TableRowActions></td>
          </tr>
        {:else}
          <tr class="hover:bg-transparent">
            <td class="p-0" colspan={5}>{@render emptyState()}</td>
          </tr>
        {/each}
      </tbody>
    </Table>
  {/snippet}
</ResponsiveCollection>
