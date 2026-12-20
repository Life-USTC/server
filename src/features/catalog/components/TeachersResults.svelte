<script lang="ts">
import RecordCollection from "#lib/components/RecordCollection.svelte";
import RecordLinkCard from "#lib/components/RecordLinkCard.svelte";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import {
  catalogLocalizedDisplayName,
  catalogPrimaryName as primaryName,
} from "@/features/catalog/lib/catalog-list-display";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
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
import DirectoryEmpty from "./DirectoryEmpty.svelte";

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
const shellCopy = getShellCopy();
</script>

<RecordCollection
  rows={teachers}
  rowKey={(teacher) => teacher.id}
  label={teacherLabels.title}
  columns={5 + Number(showTitleColumn) + Number(showEmailColumn)}
>
  {#snippet empty()}
    <DirectoryEmpty title={teacherLabels.noTeachersFound} description={teacherLabels.emptyDescription} />
  {/snippet}
  {#snippet card(teacher)}
    <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center">
    <RecordLinkCard
      href={`/catalog/teachers/${teacher.id}`}
      name={catalogLocalizedDisplayName(teacher, locale)}
      model="teacher"
      count={teacher._count.sections}
      countLabel={teacherLabels.sections}
      countHref={teacher._count.sections ? teacherSectionsHref(teacher) : undefined}
      countModel="section"
    >
      {#snippet title()}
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
      <SaveButton compact type="teacher" id={teacher.id} name={primaryName(teacher) || teacher.code || String(teacher.id)} />
    </div>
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
        <th class="w-14 px-1! text-center" scope="col">{shellCopy().shell.directory.save}</th>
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
        <CatalogTableLink href={teacherSectionsHref(teacher)} model="section" numeric>
          <span class="sr-only">{name} {teacherLabels.sections}</span>
          {sectionCount}
        </CatalogTableLink>
      {:else}
        <span class="ps-8">0</span>
      {/if}
    </td>
    <td class="px-1! text-center"><SaveButton compact type="teacher" id={teacher.id} name={primaryName(teacher) || teacher.code || String(teacher.id)} /></td>
  {/snippet}
</RecordCollection>
