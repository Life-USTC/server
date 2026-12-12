<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { formatBusVersionEffectiveRange } from "@/features/admin/lib/admin-bus-formatters";
import { getWorkspacePageCopy } from "@/lib/shell/page-copy";
import { matchTableFilter, type TableFilterField } from "@/lib/table-filters";
import {
  createCampusTimestampFormatter,
  formatShanghaiDate,
} from "@/lib/time/shanghai-format";
import AdminBusVersionActions from "./AdminBusVersionActions.svelte";
import AdminBusVersionStatusBadge from "./AdminBusVersionStatusBadge.svelte";
import type {
  AdminBusCopy,
  AdminBusEnhancedAction,
  AdminBusVersion,
} from "./admin-bus-types";

interface Props {
  copy: AdminBusCopy;
  enhancedAction: AdminBusEnhancedAction;
  locale: string;
  onDelete: (version: AdminBusVersion) => void;
  pendingAction: string | null;
  versions: AdminBusVersion[];
}

let { copy, enhancedAction, locale, onDelete, pendingAction, versions }: Props =
  $props();
let draft = $state<Record<string, string>>({});
let applied = $state<Record<string, string>>({});
const common = $derived(
  getWorkspacePageCopy(locale === "en-us" ? "en-us" : "zh-cn").common,
);
const formatDate = $derived(createCampusTimestampFormatter(locale));
const columns = $derived<TableFilterField[][]>([
  [
    { name: "title", label: copy.colTitle },
    { name: "sourceMessage", label: copy.filterSource },
  ],
  [{ name: "key", label: copy.colKey }],
  [
    {
      name: "tripCount",
      label: copy.colTrips,
      type: "number",
      min: 0,
      step: 1,
    },
  ],
  [
    { name: "effectiveFrom", label: copy.filterEffectiveFrom, type: "date" },
    { name: "effectiveUntil", label: copy.filterEffectiveUntil, type: "date" },
  ],
  [{ name: "importedAt", label: copy.colImported, type: "date" }],
  [
    {
      name: "isEnabled",
      label: copy.colStatus,
      options: [
        { value: "true", label: copy.statusActive },
        { value: "false", label: copy.statusInactive },
      ],
    },
  ],
]);
const visibleVersions = $derived(
  versions.filter((version) =>
    columns.flat().every((field) => {
      const value = version[field.name as keyof AdminBusVersion];
      return matchTableFilter(
        field.type === "date"
          ? value
            ? formatShanghaiDate(value as string | Date)
            : null
          : typeof value === "boolean"
            ? String(value)
            : (value as string | number | null),
        field,
        applied,
      );
    }),
  ),
);
function change(patch: Record<string, string>) {
  draft = { ...draft, ...patch };
}
function apply(event: SubmitEvent) {
  event.preventDefault();
  applied = { ...draft };
}
</script>

{#snippet actions(version: AdminBusVersion, compact = false)}
  <AdminBusVersionActions {copy} {enhancedAction} {onDelete} {pendingAction} {version} {compact} />
{/snippet}

{#snippet column(index: number, view: "desktop" | "mobile" = "desktop")}
  <TableFieldFilter label={index === 3 ? copy.colEffective : columns[index][0].label} fields={columns[index]} values={draft} onchange={change} labels={common.tableFilters} idPrefix={`admin-bus-${view}-${index}`} formId="admin-bus-filters" />
{/snippet}

<section class="grid min-w-0 gap-3">
  <form id="admin-bus-filters" onsubmit={apply} class="flex flex-wrap items-center gap-3">
    <Button type="submit">{common.applyFilters}</Button>
  </form>
  <RecordCollection
    rows={visibleVersions}
    rowKey={(version) => version.id}
    label={copy.colTitle}
    columns={7}
    tableClass="min-w-[68rem]"
  >
    {#snippet empty()}
      <CollectionEmpty variant="compact" description={copy.noVersions} />
    {/snippet}
    {#snippet mobileHeader()}
      {#each columns as fields, index (fields[0].name)}
        {@render column(index, "mobile")}
      {/each}
    {/snippet}
    {#snippet card(version)}
      <MobileListCard>
        <Item.Content class="min-w-0">
          <Item.Title class="block line-clamp-none">{version.title}</Item.Title>
          <Item.Description class="line-clamp-none font-mono wrap-anywhere">{version.key}</Item.Description>
          {#if version.sourceMessage}
            <Item.Description class="line-clamp-none wrap-anywhere">{version.sourceMessage}</Item.Description>
          {/if}
        </Item.Content>
        <Item.Actions>
          <AdminBusVersionStatusBadge {copy} {version} />
        </Item.Actions>
        <Item.Footer class="block">
          <dl class="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt class="text-muted-foreground text-xs">{copy.colTrips}</dt>
              <dd class="text-muted-foreground tabular-nums">{version.tripCount}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground text-xs">{copy.colImported}</dt>
              <dd class="tabular-nums">{formatDate(version.importedAt)}</dd>
            </div>
            <div class="col-span-2">
              <dt class="text-muted-foreground text-xs">{copy.colEffective}</dt>
              <dd class="tabular-nums">
                {formatBusVersionEffectiveRange(version)}
              </dd>
            </div>
          </dl>
          {#if !version.isEnabled}
            <div class="mt-3 flex justify-end">
              {@render actions(version, true)}
            </div>
          {/if}
        </Item.Footer>
      </MobileListCard>
    {/snippet}
    {#snippet header()}
      <thead>
        <tr>
          <th scope="col" class="w-[25%]">{@render column(0)}</th>
          <th scope="col" class="w-[17%]">{@render column(1)}</th>
          <th scope="col" class="w-[9%]">{@render column(2)}</th>
          <th scope="col" class="w-[18%]">{@render column(3)}</th>
          <th scope="col" class="w-[14%]">{@render column(4)}</th>
          <th scope="col" class="w-[10%]">{@render column(5)}</th>
          <th scope="col" class="w-20 min-w-20">
            <span class="sr-only">{copy.colActions}</span>
          </th>
        </tr>
      </thead>
    {/snippet}
    {#snippet cells(version)}
      <td class="max-w-0">
        <span class="block max-w-full" title={version.title}>
          <TruncatedText class="font-medium" text={version.title} />
        </span>
        <span class="block max-w-full" title={version.sourceMessage}>
          <TruncatedText
            class="text-muted-foreground text-xs"
            text={version.sourceMessage}
          />
        </span>
      </td>
      <td class="max-w-0">
        <span class="block max-w-full truncate font-mono text-sm" title={version.key}>
          {version.key}
        </span>
      </td>
      <td class="text-left tabular-nums">{version.tripCount}</td>
      <td class="text-muted-foreground">
        {formatBusVersionEffectiveRange(version)}
      </td>
      <td class="whitespace-nowrap text-left tabular-nums text-muted-foreground">
        {formatDate(version.importedAt)}
      </td>
      <td class="text-left">
        <AdminBusVersionStatusBadge {copy} {version} />
      </td>
      <td class="w-20 min-w-20 text-left">
        {@render actions(version)}
      </td>
    {/snippet}
  </RecordCollection>
</section>
