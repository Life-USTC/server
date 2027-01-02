<script lang="ts">
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import { onMount } from "svelte";
import ActiveFilters from "#lib/components/ActiveFilters.svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import FilterActions from "#lib/components/FilterActions.svelte";
import FilterToolbar from "#lib/components/FilterToolbar.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import PageLayout from "#lib/components/PageLayout.svelte";
import Panel from "#lib/components/Panel.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import * as Popover from "#lib/components/ui/popover/index.js";
import { createCampusTimestampFormatter } from "#lib/time/shanghai-format.js";
import type { EndlessScrollState } from "@/lib/navigation/endless-list.svelte";
import { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { activeTableFilters, type TableFilterField } from "@/lib/table-filters";
import { formatBytes } from "@/shared/lib/format-bytes";
import { formatMessage } from "@/shared/lib/format-message";
import { afterNavigate, goto } from "$app/navigation";
import type { PageData } from "../../../routes/workspace/uploads/$types";
import UploadManageDialog from "./UploadManageDialog.svelte";

let { data, endless }: { data: PageData; endless: EndlessScrollState } =
  $props();
const copy = $derived(data.copy.uploads);
const common = $derived(data.copy.common);
const appliedFilters = $derived(data.filters);
const draft = createFilterDraft(() => appliedFilters);
let ready = $state(false);
let filtersOpen = $state(false);
let dateOpen = $state(false);
onMount(() => {
  ready = true;
});
const fields = $derived<TableFilterField[]>([
  { name: "filename", label: copy.tableName },
  {
    name: "size",
    label: copy.tableSize,
    description: copy.filterSizeDescription,
    type: "number",
    min: 0,
    step: 1,
  },
  { name: "createdAt", label: copy.tableUploaded, type: "date" },
]);
afterNavigate(({ type }) => {
  if (type === "form") return;
  dateOpen = false;
});
function reset() {
  draft.replace(
    Object.fromEntries(Object.keys(draft.values).map((name) => [name, ""])),
  );
  filtersOpen = false;
  dateOpen = false;
  void goto("/workspace/uploads");
}
const activeFilters = $derived(
  activeTableFilters(
    "/workspace/uploads",
    appliedFilters,
    fields,
    common.tableFilters,
  ).map((filter) => ({
    ...filter,
    removeLabel: formatMessage(copy.removeCondition, {
      condition: filter.label,
    }),
  })),
);

function removeFilter(event: MouseEvent, href: string) {
  const name = activeFilters.find((item) => item.href === href)?.name;
  if (name) draft.remove(event, [name, `${name}Op`, `${name}Max`]);
}
const formatDate = $derived(createCampusTimestampFormatter(data.locale));
type Upload = PageData["uploads"][number];
let selected = $state<{ upload: Upload; action: "rename" | "delete" } | null>(
  null,
);
</script>

<svelte:head><title>{copy.title} - Life@USTC</title></svelte:head>

{#snippet uploadedAt(upload: Upload)}
  <time datetime={upload.createdAt}>{formatDate(upload.createdAt)}</time>
{/snippet}

{#snippet uploadActions(upload: Upload)}
  <div class="flex flex-wrap items-center gap-1">
    <Button
      href={`/api/workspace/uploads/${encodeURIComponent(upload.id)}/download`}
      variant="outline"
      size="sm"
      aria-label={copy.downloadAction + ' ' + upload.filename}
    >{copy.downloadAction}</Button>
    <Button
      variant="ghost"
      size="sm"
      aria-label={copy.renameAction + ' ' + upload.filename}
      onclick={() => selected = { upload, action: "rename" }}
    >{copy.renameAction}</Button>
    <Button
      variant="ghost"
      size="sm"
      class="text-destructive-text hover:text-destructive-text"
      aria-label={copy.deleteAction + ' ' + upload.filename}
      onclick={() => selected = { upload, action: "delete" }}
    >{copy.deleteAction}</Button>
  </div>
{/snippet}

{#snippet filterActions()}
  <FilterActions
    compact
    resetLabel={copy.reset}
    onreset={reset}
    disabled={!ready}
  />
{/snippet}

<PageLayout>
  {#snippet header()}
    <PageHeader title={copy.title}>
      {#snippet belowTitle()}
        <p class="mt-1 text-sm text-muted-foreground">{copy.description} · {copy.newestFirst}</p>
      {/snippet}
      {#snippet meta()}
        <div class="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground sm:grid sm:text-right">
          <p class="font-medium text-foreground tabular-nums">
            {formatMessage(copy.usageLabel, { used: formatBytes(data.usedBytes), total: formatBytes(data.quotaBytes) })}
          </p>
          <p>{formatMessage(copy.fileLimit, { size: formatBytes(data.maxFileSizeBytes) })}</p>
        </div>
      {/snippet}
    </PageHeader>
  {/snippet}
  <Panel>
    <form id="uploads-filters" action="/workspace/uploads" method="get" onsubmit={draft.submit} use:draft.autoSubmit data-sveltekit-reset="false" data-sveltekit-replacestate data-slot="collection-header">
      {#each Object.entries(draft.values) as [name, value] (name)}
        {#if value}<input type="hidden" {name} {value} />{/if}
      {/each}
      <FilterToolbar
        filterTitle={copy.moreConditions}
        closeLabel={common.close}
        bind:open={filtersOpen}
        disabled={!ready}
        advancedBeforeActions
      >
        {#snippet primary()}
          <div class="w-full min-w-0 @min-[34rem]/filters:w-auto @min-[34rem]/filters:min-w-36 @min-[34rem]/filters:flex-1">
            <SearchField
              id="uploads-filename"
              label={copy.searchFilename}
              placeholder={copy.searchFilename}
              value={draft.values.filename ?? ""}
              oninput={(event) => draft.update({ filename: event.currentTarget.value })}
              disabled={!ready}
            />
          </div>
          <Popover.Root bind:open={dateOpen}>
            <Popover.Trigger>
              {#snippet render({ props })}
                <Button
                  {...props}
                  type="button"
                  variant="outline"
                  class="@max-[19rem]/filters:size-11 @max-[19rem]/filters:p-0"
                  title={copy.tableUploaded}
                  disabled={!ready}
                >
                  <CalendarDays class="@min-[19rem]/filters:hidden" aria-hidden="true" />
                  <span class="@max-[19rem]/filters:sr-only">{copy.tableUploaded}</span>
                  <ChevronDown class="@max-[19rem]/filters:hidden" data-icon="inline-end" />
                </Button>
              {/snippet}
            </Popover.Trigger>
            <Popover.Content role="dialog" aria-label={copy.tableUploaded} align="start" class="max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto">
              <TableFilterFields
                fields={fields.filter((field) => field.name === "createdAt")}
                values={draft.values}
                onchange={draft.update}
                labels={common.tableFilters}
                idPrefix="uploads"
                formId="uploads-filters"
              />
            </Popover.Content>
          </Popover.Root>
        {/snippet}
        {#snippet advanced()}
          <TableFilterFields
            fields={fields.filter((field) => field.name === "size")}
            values={draft.values}
            onchange={draft.update}
            labels={common.tableFilters}
            idPrefix="uploads"
            formId="uploads-filters"
            stackOperators
          />
        {/snippet}
        {#snippet advancedFooter()}
          {#if filtersOpen}{@render filterActions()}{/if}
        {/snippet}
        {#snippet actions()}{#if !filtersOpen}{@render filterActions()}{/if}{/snippet}
      </FilterToolbar>
    </form>
    <ActiveFilters items={activeFilters} ariaLabel={copy.appliedConditions} clearLabel={copy.reset} disabled={!ready} onremove={removeFilter} />
    <RecordCollection
      rows={data.uploads}
      rowKey={(upload) => upload.id}
      label={copy.title}
      columns={4}
    >
      {#snippet empty()}
        <CollectionEmpty
          title={data.hasUploads ? copy.noMatchTitle : copy.emptyTitle}
          description={data.hasUploads ? copy.noMatchDescription : copy.emptyDescription}
        />
      {/snippet}
      {#snippet card(upload)}
        <MobileListCard>
          <Item.Content class="min-w-0">
            <Item.Title class="block line-clamp-none max-w-full [overflow-wrap:anywhere]">{upload.filename}</Item.Title>
            <Item.Description>{formatBytes(upload.size)} · {@render uploadedAt(upload)}</Item.Description>
            {@render uploadActions(upload)}
          </Item.Content>
        </MobileListCard>
      {/snippet}
      {#snippet header()}
        <thead>
          <tr>
            <th scope="col">{copy.tableName}</th>
            <th scope="col">{copy.tableSize}</th>
            <th scope="col">{copy.tableUploaded}</th>
            <th scope="col">{copy.tableActions}</th>
          </tr>
        </thead>
      {/snippet}
      {#snippet cells(upload)}
        <td class="max-w-64 whitespace-normal font-medium [overflow-wrap:anywhere]">{upload.filename}</td>
        <td class="tabular-nums">{formatBytes(upload.size)}</td>
        <td>{@render uploadedAt(upload)}</td>
        <td>{@render uploadActions(upload)}</td>
      {/snippet}
    </RecordCollection>
    {#snippet footer()}
      <EndlessScroll state={endless} labels={common.endlessScroll} />
    {/snippet}
  </Panel>
</PageLayout>
{#if selected}
  <UploadManageDialog {...selected} {copy} close={() => selected = null} />
{/if}
