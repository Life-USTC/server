<script lang="ts">
import TeacherIcon from "@lucide/svelte/icons/user-round";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import RecordLinkCard from "#lib/components/RecordLinkCard.svelte";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import {
  catalogLocalizedDisplayName,
  catalogPrimaryName as primaryName,
} from "@/features/catalog/lib/catalog-list-display";
import { page as routePage } from "$app/state";
import CatalogColumnFilter from "./CatalogColumnFilter.svelte";
import CatalogEntityName from "./CatalogEntityName.svelte";
import CatalogTableLink from "./CatalogTableLink.svelte";
import type { CatalogColumnFilterProps } from "./catalog-column-filters";
import type {
  TeacherListCommonLabels,
  TeacherListLabels,
  TeacherListRow,
} from "./catalog-teacher-list-types";

interface Props {
  commonLabels: TeacherListCommonLabels;
  columnFilters: Record<string, CatalogColumnFilterProps>;
  teacherLabels: TeacherListLabels;
  teachers: TeacherListRow[];
}

let { commonLabels, columnFilters, teacherLabels, teachers }: Props = $props();

const locale = $derived(routePage.data.locale ?? "zh-cn");
const showTitleColumn = $derived(Boolean(columnFilters.title));
const showEmailColumn = $derived(Boolean(columnFilters.email));

function teacherSectionsHref(teacher: TeacherListRow) {
  return `/catalog/teachers/${teacher.id}/sections`;
}
</script>

<RecordCollection
  rows={teachers}
  rowKey={(teacher) => teacher.id}
  label={teacherLabels.title}
  columns={4 + Number(showTitleColumn) + Number(showEmailColumn)}
>
  {#snippet empty()}
    <CollectionEmpty title={teacherLabels.noTeachersFound} description={teacherLabels.emptyDescription} />
  {/snippet}
  {#snippet card(teacher)}
    <RecordLinkCard
      href={`/catalog/teachers/${teacher.id}`}
      name={catalogLocalizedDisplayName(teacher, locale)}
      count={teacher._count.sections}
      countLabel={teacherLabels.sections}
      countHref={teacher._count.sections ? teacherSectionsHref(teacher) : undefined}
    >
      {#snippet title()}
        <TeacherIcon aria-hidden="true" class="me-1 inline size-4 align-[-0.125em]" />
        <CatalogEntityName item={teacher} {locale} />
      {/snippet}
      <RecordMetadata code={teacher.code} values={[
        primaryName(teacher.department) || teacherLabels.noDepartment,
        showTitleColumn ? primaryName(teacher.teacherTitle) : null,
      ]} />
      {#if showEmailColumn && teacher.email}
        <span class="record-meta wrap-anywhere">{teacher.email}</span>
      {/if}
    </RecordLinkCard>
  {/snippet}
  {#snippet header()}
    <thead>
      <tr>
        <th scope="col" class="pl-8"><CatalogColumnFilter {...columnFilters.name} idPrefix="desktop-teacher-name" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.code} idPrefix="desktop-teacher-code" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.department} idPrefix="desktop-teacher-department" /></th>
        {#if showTitleColumn}
          <th scope="col"><CatalogColumnFilter {...columnFilters.title} idPrefix="desktop-teacher-title" /></th>
        {/if}
        {#if showEmailColumn}
          <th scope="col"><CatalogColumnFilter {...columnFilters.email} idPrefix="desktop-teacher-email" /></th>
        {/if}
        <th scope="col" class="pl-8"><CatalogColumnFilter {...columnFilters.sections} idPrefix="desktop-teacher-sections" /></th>
      </tr>
    </thead>
  {/snippet}
  {#snippet cells(teacher)}
    {@const name = catalogLocalizedDisplayName(teacher, locale)}
    {@const sectionCount = teacher._count.sections}
    <td class="p-0">
      <CatalogTableLink class="font-medium" href={`/catalog/teachers/${teacher.id}`}>
        <TruncatedText text={name}>
          <CatalogEntityName item={teacher} {locale} />
        </TruncatedText>
      </CatalogTableLink>
    </td>
    <td class="font-mono whitespace-nowrap">{teacher.code || "-"}</td>
    <td><TruncatedText text={primaryName(teacher.department) || teacherLabels.noDepartment} /></td>
    {#if showTitleColumn}
      <td>{primaryName(teacher.teacherTitle) || commonLabels.unknown}</td>
    {/if}
    {#if showEmailColumn}
      <td><TruncatedText text={teacher.email ?? "-"} /></td>
    {/if}
    <td class="p-0 whitespace-nowrap tabular-nums">
      {#if sectionCount > 0}
        <CatalogTableLink href={teacherSectionsHref(teacher)} numeric>
          <span class="sr-only">{name} {teacherLabels.sections}</span>
          {sectionCount}
        </CatalogTableLink>
      {:else}
        <span class="ps-8">0</span>
      {/if}
    </td>
  {/snippet}
</RecordCollection>
