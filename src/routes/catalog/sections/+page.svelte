<script lang="ts">
import * as Item from "#lib/components/ui/item/index.js";
import CatalogColumnFilter from "@/features/catalog/components/CatalogColumnFilter.svelte";
import CatalogListPage from "@/features/catalog/components/CatalogListPage.svelte";
import type { CatalogColumnFilterProps } from "@/features/catalog/components/catalog-column-filters";
import SectionGroups from "@/features/catalog/components/SectionGroups.svelte";
import SectionsResults from "@/features/catalog/components/SectionsResults.svelte";
import { createCatalogList } from "@/features/catalog/lib/create-catalog-list";
import { sectionTableFields } from "@/features/catalog/lib/section-table-fields";
import { tableFilterPageHref } from "@/lib/table-filter-query";
import { activeTableFilters } from "@/lib/table-filters";
import { formatMessage } from "@/shared/lib/format-message";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const { endless, draft } = createCatalogList(
  () => data,
  (row) => row.jwId,
);
const formId = "section-filters";
const locale = $derived(page.data.locale ?? "zh-cn");
const commonLabels = $derived(data.labels.common);
const sectionLabels = $derived(data.labels.sections);
const { fields, extraFields } = $derived(
  sectionTableFields(
    data.filterOptions,
    sectionLabels,
    locale,
    data.management?.data.copy.subscriptions.kindEditor,
  ),
);
const columnLabels = $derived({
  semester: sectionLabels.semester,
  course: sectionLabels.courseName,
  code: sectionLabels.sectionCode,
  teacher: sectionLabels.teachers,
  credits: sectionLabels.credits,
  capacity: sectionLabels.capacity,
  campus: sectionLabels.campus,
});
const sortLabels = $derived({
  semester: sectionLabels.filters.sortSemester,
  course: sectionLabels.filters.sortCourse,
  code: sectionLabels.filters.sortCode,
  teacher: sectionLabels.filters.sortTeacherCount,
  credits: sectionLabels.filters.sortCredits,
  capacity: sectionLabels.filters.sortCapacity,
  campus: sectionLabels.filters.sortCampus,
});
const defaults = $derived({
  values: draft.values,
  onchange: draft.update,
  labels: commonLabels.tableFilters,
  formId,
});
const columnFilters = $derived<Record<string, CatalogColumnFilterProps>>(
  Object.fromEntries(
    Object.entries(fields).map(([key, columnFields]) => [
      key,
      {
        ...defaults,
        label: columnLabels[key as keyof typeof columnLabels],
        fields: columnFields,
        sorting: {
          key,
          label: sortLabels[key as keyof typeof sortLabels],
          ascending: sectionLabels.filters.orderAsc,
          descending: sectionLabels.filters.orderDesc,
          default: sectionLabels.filters.defaultSort,
        },
      },
    ]),
  ),
);
const activeFilters = $derived([
  ...activeTableFilters(
    "/catalog/sections",
    data.filters,
    [
      { name: "search", label: commonLabels.search },
      ...Object.values(fields).flat(),
      ...extraFields,
      ...data.references,
    ],
    commonLabels.tableFilters,
  ),
  ...(data.filters.sort
    ? [
        {
          href: tableFilterPageHref("/catalog/sections", {
            ...data.filters,
            page: "",
            sort: "",
            order: "",
          }),
          label: `${sectionLabels.filters.sortBy}: ${sortLabels[data.filters.sort as keyof typeof sortLabels] ?? data.filters.sort} · ${data.filters.order === "desc" ? sectionLabels.filters.orderDesc : sectionLabels.filters.orderAsc}`,
        },
      ]
    : []),
]);
const description = $derived(
  data.filters.search
    ? formatMessage(sectionLabels.searchFor, { query: data.filters.search })
    : sectionLabels.subtitle,
);
const memberships = $derived(
  new Map(
    data.management?.data.subscriptions?.subscriptions.flatMap((term) =>
      term.sections.map((section) => [section.jwId, section] as const),
    ) ?? [],
  ),
);
</script>

{#snippet membership(jwId:number)}
  {@const section = memberships.get(jwId)}
  {#if data.management && section}
    <data.management.Actions signedData={data.management.data} {section} />
  {/if}
{/snippet}

<CatalogListPage
  grouped={Boolean(data.grouped)}
  title={sectionLabels.title}
  {endless} {commonLabels} {activeFilters}
  clearHref="/catalog/sections" filterTitle={sectionLabels.summary.filters}
  searchLabel={sectionLabels.searchLabel} searchPlaceholder={sectionLabels.searchPlaceholder}
  {draft} {formId} {columnFilters}
>
  {#snippet tools()}
    {#if data.management}
      <data.management.Tools signedData={data.management.data} />
    {/if}
  {/snippet}
  {#snippet extraFilters()}
    {#each extraFields as field (field.name)}<CatalogColumnFilter inline {...defaults} label={field.label} fields={[field]} idPrefix={"section-extra-" + field.name} />{/each}
    <details class="text-sm"><summary class="cursor-pointer py-2">{sectionLabels.searchHelpTitle}</summary>
      <p class="mb-3 text-sm text-muted-foreground">{sectionLabels.searchHelpDescription}</p>
      <Item.Group>
        {#each sectionLabels.searchHelpExamples as example (example.syntax)}
          <Item.Root size="sm"><Item.Content><Item.Title class="line-clamp-none break-all"><code>{example.syntax}</code></Item.Title><Item.Description class="line-clamp-none">{example.description}</Item.Description><Item.Description class="line-clamp-none break-all"><code>{example.example}</code></Item.Description></Item.Content></Item.Root>
        {/each}
      </Item.Group>
    </details>
  {/snippet}
  {#if data.grouped}
    <SectionGroups actions={data.management ? membership : undefined} grouped={data.grouped} pagination={data.pagination} />
  {:else}
    <SectionsResults actions={data.management ? membership : undefined} {columnFilters} rows={endless.items} filters={data.filters} {description} {sectionLabels} />
  {/if}
</CatalogListPage>
