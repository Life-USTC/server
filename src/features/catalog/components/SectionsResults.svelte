<script lang="ts">
import MobileListCard from "#lib/components/MobileListCard.svelte";
import ModelIcon from "#lib/components/ModelIcon.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import TruncatedCode from "#lib/components/TruncatedCode.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import * as Item from "#lib/components/ui/item/index.js";
import {
  catalogLocalizedNames,
  catalogPrimaryName as primaryName,
  sectionCreditLabel,
} from "@/features/catalog/lib/catalog-list-display";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { page as routePage } from "$app/state";
import CatalogColumnFilter from "./CatalogColumnFilter.svelte";
import CatalogTableLink from "./CatalogTableLink.svelte";
import type { CatalogColumnFilterProps } from "./catalog-column-filters";
import type {
  SectionListFilters,
  SectionListLabels,
  SectionListRow,
} from "./catalog-section-list-types";
import DirectoryEmpty from "./DirectoryEmpty.svelte";

interface Props {
  actions?: import("svelte").Snippet<[number]>;
  columnFilters: Record<string, CatalogColumnFilterProps>;
  rows: SectionListRow[];
  filters: SectionListFilters;
  description: string;
  sectionLabels: SectionListLabels;
}

let {
  actions,
  columnFilters,
  rows,
  filters,
  description,
  sectionLabels,
}: Props = $props();

const locale = $derived(routePage.data.locale ?? "zh-cn");

function semesterName(section: SectionListRow) {
  return section.semester?.nameCn
    ? formatSemesterName(locale, section.semester.nameCn)
    : sectionLabels.noSemester;
}

function capacity(section: SectionListRow) {
  return `${section.stdCount ?? "-"} / ${section.limitCount ?? "-"}`;
}

function sortDirection(key: string) {
  if (filters.sort === key)
    return filters.order === "desc" ? "descending" : "ascending";
}
const shellCopy = getShellCopy();
</script>

<RecordCollection
  {rows}
  rowKey={(section) => section.jwId}
  label={sectionLabels.title}
  columns={8}
  tableClass="table-fixed"
>
  {#snippet empty()}
    <DirectoryEmpty title={sectionLabels.noSectionsFound} {description} />
  {/snippet}
  {#snippet card(section)}
    {@const sectionHref = `/catalog/sections/${section.jwId}`}
    <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center">
    <MobileListCard href={sectionHref}>
      <Item.Content class="min-w-0">
        <Item.Title class="block line-clamp-none"><ModelIcon model="section" />{primaryName(section.course) || section.code}</Item.Title>
        {#if section.teachers.length}
          <Item.Description class="line-clamp-none">{catalogLocalizedNames(section.teachers, locale)}</Item.Description>
        {/if}
        <RecordMetadata code={section.code} values={[semesterName(section), primaryName(section.campus)]} />
        <RecordMetadata values={[sectionCreditLabel(section.credits, sectionLabels), `${sectionLabels.capacity}: ${capacity(section)}`]} />
      </Item.Content>
    </MobileListCard>
      <div class="flex flex-wrap items-center justify-end">{@render actions?.(Number(section.jwId))}<SaveButton compact type="section" id={section.jwId} name={primaryName(section.course) || section.code} /></div>
    </div>
  {/snippet}
  {#snippet header()}
    <colgroup>
      <col class="w-36" />
      <col />
      <col class="w-36" />
      <col class="w-36" />
      <col class="w-20" />
      <col class="w-24" />
      <col class="w-28" />
      <col class={actions ? "w-48" : "w-14"} />
    </colgroup>
    <thead>
      <tr>
        <th scope="col" class="w-36" aria-sort={sortDirection("semester")}><CatalogColumnFilter {...columnFilters.semester} idPrefix="desktop-section-semester" /></th>
        <th scope="col" class="pl-8" aria-sort={sortDirection("course")}><CatalogColumnFilter {...columnFilters.course} idPrefix="desktop-section-course" /></th>
        <th scope="col" class="w-36" aria-sort={sortDirection("code")}><CatalogColumnFilter {...columnFilters.code} idPrefix="desktop-section-code" /></th>
        <th scope="col" class="w-36" aria-sort={sortDirection("teacher")}><CatalogColumnFilter {...columnFilters.teacher} idPrefix="desktop-section-teacher" /></th>
        <th scope="col" class="w-20" aria-sort={sortDirection("credits")}><CatalogColumnFilter {...columnFilters.credits} idPrefix="desktop-section-credits" /></th>
        <th scope="col" class="w-24" aria-sort={sortDirection("capacity")}><CatalogColumnFilter {...columnFilters.capacity} idPrefix="desktop-section-capacity" /></th>
        <th scope="col" class="w-28" aria-sort={sortDirection("campus")}><CatalogColumnFilter {...columnFilters.campus} idPrefix="desktop-section-campus" /></th>
        <th class="px-1! text-center" scope="col">{actions ? shellCopy().shell.directory.joined : shellCopy().shell.directory.save}</th>
      </tr>
    </thead>
  {/snippet}
  {#snippet cells(section)}
    <td class="whitespace-nowrap"><TruncatedText text={semesterName(section)} /></td>
    <td class="p-0">
      <CatalogTableLink class="font-medium" href={`/catalog/sections/${section.jwId}`}>
        <span class="record-title">{primaryName(section.course) || section.code}</span>
      </CatalogTableLink>
    </td>
    <td><TruncatedCode text={section.code} /></td>
    <td><TruncatedText text={catalogLocalizedNames(section.teachers, locale) || "-"} /></td>
    <td class="tabular-nums">{section.credits ?? "-"}</td>
    <td class="tabular-nums">{capacity(section)}</td>
    <td>{primaryName(section.campus) || "-"}</td>
    <td class="px-1! text-center"><div class="flex flex-wrap items-center justify-end">{@render actions?.(Number(section.jwId))}<SaveButton compact type="section" id={section.jwId} name={primaryName(section.course) || section.code} /></div></td>
  {/snippet}
</RecordCollection>
