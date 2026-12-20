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
  CourseListLabels,
  CourseListRow,
} from "./catalog-course-list-types";
import DirectoryEmpty from "./DirectoryEmpty.svelte";

interface Props {
  columnFilters: Record<string, CatalogColumnFilterProps>;
  description: string;
  courseLabels: CourseListLabels;
  rows: CourseListRow[];
}

let { columnFilters, description, courseLabels, rows }: Props = $props();

const locale = $derived(routePage.data.locale ?? "zh-cn");
const shellCopy = getShellCopy();
</script>

<RecordCollection
  {rows}
  rowKey={(course) => course.jwId}
  label={courseLabels.title}
  columns={6}
>
  {#snippet empty()}
    <DirectoryEmpty title={courseLabels.noCoursesFound} {description} />
  {/snippet}
  {#snippet card(course)}
    {@const courseHref = `/catalog/courses/${course.jwId}`}
    <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center">
    <MobileListCard href={courseHref}>
      <Item.Content class="min-w-0">
        <Item.Title class="block line-clamp-none">
          <ModelIcon model="course" />
          <CatalogEntityName item={course} {locale} />
        </Item.Title>
      </Item.Content>
      <Item.Actions class="max-w-[45%]"><TruncatedCode text={course.code} /></Item.Actions>
      <RecordMetadata values={[
        primaryName(course.educationLevel),
        course.category ? catalogLocalizedDisplayName(course.category, locale) : null,
        primaryName(course.classType),
      ]} />
    </MobileListCard>
      <SaveButton compact type="course" id={course.jwId} name={primaryName(course) || course.code} />
    </div>
  {/snippet}
  {#snippet header()}
    <thead>
      <tr>
        <th scope="col" class="pl-8"><CatalogColumnFilter {...columnFilters.name} idPrefix="desktop-course-name" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.code} idPrefix="desktop-course-code" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.educationLevel} idPrefix="desktop-course-educationLevel" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.category} idPrefix="desktop-course-category" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.classType} idPrefix="desktop-course-classType" /></th>
        <th class="w-14 px-1! text-center" scope="col">{shellCopy().shell.directory.save}</th>
      </tr>
    </thead>
  {/snippet}
  {#snippet cells(course)}
    <td class="p-0">
      <CatalogTableLink class="font-medium" href={`/catalog/courses/${course.jwId}`}>
        <TruncatedText text={catalogLocalizedDisplayName(course, locale)}>
          <CatalogEntityName item={course} {locale} />
        </TruncatedText>
      </CatalogTableLink>
    </td>
    <td><TruncatedCode text={course.code} /></td>
    <td>{primaryName(course.educationLevel) || "-"}</td>
    <td>{course.category ? catalogLocalizedDisplayName(course.category, locale) : "-"}</td>
    <td>{primaryName(course.classType) || "-"}</td>
    <td class="px-1! text-center"><SaveButton compact type="course" id={course.jwId} name={primaryName(course) || course.code} /></td>
  {/snippet}
</RecordCollection>
