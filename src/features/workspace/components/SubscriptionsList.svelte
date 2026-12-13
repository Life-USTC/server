<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import ClassIcon from "@lucide/svelte/icons/graduation-cap";
import Pencil from "@lucide/svelte/icons/pencil";
import UserMinus from "@lucide/svelte/icons/user-minus";
import { toast } from "@ui-sdk/svelte/toast";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import TableRowActions from "#lib/components/TableRowActions.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import SubscriptionCancelDialog from "@/features/subscriptions/components/SubscriptionCancelDialog.svelte";
import { removeSubscribedSectionIds } from "@/features/subscriptions/lib/subscription-import-client";
import { formatMessage } from "@/features/workspace/lib/overview-formatters";
import {
  filterSubscriptionGroups,
  groupSubscribedSectionsBySemester,
  subscriptionFilterFields,
} from "@/features/workspace/lib/subscription-section-utils";
import type {
  SubscribedSection,
  WorkspaceTabCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { invalidateAll } from "$app/navigation";
import SubscriptionKindDialog from "./SubscriptionKindDialog.svelte";
import SubscriptionsCardsView from "./SubscriptionsCardsView.svelte";
import WorkspaceFilteredList from "./WorkspaceFilteredList.svelte";

let {
  sections,
  copy,
  locale,
}: {
  sections: SubscribedSection[];
  copy: WorkspaceTabCopy<"subscriptions">;
  locale: string;
} = $props();
const {
  subscriptions: subscriptionsCopy,
  sectionDetail: sectionCopy,
  workspace: workspaceCopy,
} = $derived(copy);
let applied = $state<Record<string, string>>({});
const groups = $derived(
  groupSubscribedSectionsBySemester(
    sections,
    workspaceCopy.notAvailable,
    locale,
  ),
);
const fields = $derived(subscriptionFilterFields(groups, copy));
const sectionGroups = $derived(
  filterSubscriptionGroups(groups, fields, applied),
);

let editingSection: SubscribedSection | null = $state(null);

function requestEditKind(section: SubscribedSection) {
  editingSection = section;
}

let removingSectionId = $state<number | null>(null);
let pendingRemoveSection: SubscribedSection | null = $state(null);
let removeDialogOpen = $state(false);

function teacherNames(section: SubscribedSection) {
  return (
    section.teachers
      .map((teacher) => teacher.namePrimary)
      .filter(Boolean)
      .join(", ") || sectionCopy.noTeachersListed
  );
}

function courseName(section: SubscribedSection) {
  return section.course.namePrimary ?? workspaceCopy.notAvailable;
}

function requestRemoveSection(section: SubscribedSection) {
  pendingRemoveSection = section;
  removeDialogOpen = true;
}

async function confirmRemoveSection() {
  if (!pendingRemoveSection || removingSectionId !== null) return false;
  removingSectionId = pendingRemoveSection.id;
  try {
    await removeSubscribedSectionIds({
      sectionIds: [removingSectionId],
      errorMessage: subscriptionsCopy.optOutError,
    });
  } catch {
    removingSectionId = null;
    return false;
  }
  try {
    await invalidateAll();
    toast.success(subscriptionsCopy.optOutSuccessDescription);
  } catch {
    toast.error(subscriptionsCopy.bulkImport.refreshFailed);
  } finally {
    removingSectionId = null;
  }
  return true;
}

function handleRemoveDialogOpenChange(open: boolean) {
  removeDialogOpen = open;
  if (!open && removingSectionId === null) pendingRemoveSection = null;
}
</script>

{#snippet sectionActions(section: SubscribedSection)}
  <TableIconButton
    label={subscriptionsCopy.kindEditor.title}
    onclick={() => requestEditKind(section)}
    icon={Pencil}
  />

  <TableIconButton
    href={`/catalog/sections/${section.jwId}`}
    label={sectionCopy.moreDetails}
    icon={ArrowUpRight}
  />
  <TableIconButton
    disabled={removingSectionId === section.id}
    label={subscriptionsCopy.unsubscribe}
    variant="destructive"
    onclick={() => requestRemoveSection(section)}
    icon={UserMinus}
    loading={removingSectionId === section.id}
  />
{/snippet}

<WorkspaceFilteredList
  id="subscriptions-filters"
  {fields}
  bind:applied
  copy={copy.common}
  searchField={{ name: "course", label: subscriptionsCopy.search, hint: subscriptionsCopy.searchHint }}
  rangeHint={subscriptionsCopy.rangeHint}
>
  {#snippet results(reset)}
    {#if sectionGroups.length === 0}
      <CollectionEmpty
        variant="filter-clear"
        title={subscriptionsCopy.noMatches}
        description={subscriptionsCopy.filterHint}
        clearFilterLabel={copy.common.clearFilters}
        onClearFilter={reset}
      />
    {/if}
  {/snippet}
</WorkspaceFilteredList>
{#each sectionGroups as group (group.key)}
  <section class="grid min-w-0 gap-2">
    <h3 class="text-sm font-medium text-muted-foreground">
      {formatMessage(subscriptionsCopy.semesterGroup, {name:group.label})}
    </h3>
    <ResponsiveCollection workspace>
      {#snippet mobile()}
        <SubscriptionsCardsView {courseName} {teacherNames} {copy} {sectionActions} sections={group.sections} />
      {/snippet}
      {#snippet desktop()}
        <Table class="w-full table-fixed">
          <colgroup>
            <col />
            <col class="w-1/4" />
            <col class="w-20" />
            <col class="w-32" />
          </colgroup>
          <thead>
            <tr>
              <th>{subscriptionsCopy.courseName}</th>
              <th>{sectionCopy.teachers}</th>
              <th class="text-left">
                {subscriptionsCopy.credits}
              </th>
              <th>
                <span class="sr-only">{sectionCopy.moreDetails}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {#each group.sections as section (section.id)}
              <tr class="group">
                <td>
                  <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                    <a
                      class="inline-flex min-w-0 max-w-full items-center gap-1.5 py-0.5 text-sm font-medium"
                      href={`/catalog/sections/${section.jwId}`}
                    >
                      <ClassIcon aria-hidden="true" class="size-4 shrink-0" /><TruncatedText text={courseName(section)} />
                    </a>
                    {#if section.kind !== "regular"}
                      <Badge variant="secondary">{subscriptionsCopy.kindEditor[section.kind]}</Badge>
                    {/if}
                  </div>
                </td>

                <td><TruncatedText text={teacherNames(section)} /></td>
                <td class="text-left">{section.credits ?? workspaceCopy.notAvailable}</td>

                <td>
                  <div role="group" aria-label={courseName(section)}>
                    <TableRowActions>
                      {@render sectionActions(section)}
                    </TableRowActions>
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </Table>
      {/snippet}
    </ResponsiveCollection>
  </section>
{/each}

{#if pendingRemoveSection}
  <SubscriptionCancelDialog
    bind:open={removeDialogOpen}
    name={courseName(pendingRemoveSection)}
    copy={subscriptionsCopy}
    onconfirm={confirmRemoveSection}
    onOpenChange={handleRemoveDialogOpenChange}
  />
{/if}

{#if editingSection}
  <SubscriptionKindDialog section={editingSection} copy={subscriptionsCopy.kindEditor} onClose={() => { editingSection = null; }} />
{/if}
