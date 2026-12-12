<script lang="ts">
import CourseIcon from "@lucide/svelte/icons/book-open";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import RecordMetadata from "#lib/components/RecordMetadata.svelte";
import TruncatedCode from "#lib/components/TruncatedCode.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import * as Item from "#lib/components/ui/item/index.js";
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
  CourseListLabels,
  CourseListRow,
} from "./catalog-course-list-types";

interface Props {
  columnFilters: Record<string, CatalogColumnFilterProps>;
  description: string;
  courseLabels: CourseListLabels;
  rows: CourseListRow[];
}

let { columnFilters, description, courseLabels, rows }: Props = $props();

const locale = $derived(routePage.data.locale ?? "zh-cn");
</script>

<RecordCollection
  {rows}
  rowKey={(course) => course.jwId}
  label={courseLabels.title}
  columns={5}
>
  {#snippet empty()}
    <CollectionEmpty title={courseLabels.noCoursesFound} {description} />
  {/snippet}
  {#snippet card(course)}
    {@const courseHref = `/catalog/courses/${course.jwId}`}
    <MobileListCard href={courseHref}>
      <Item.Content class="min-w-0">
        <Item.Title class="block line-clamp-none">
          <CourseIcon aria-hidden="true" class="me-1 inline size-4 align-[-0.125em]" />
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
  {/snippet}
  {#snippet header()}
    <thead>
      <tr>
        <th scope="col" class="pl-8"><CatalogColumnFilter {...columnFilters.name} idPrefix="desktop-course-name" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.code} idPrefix="desktop-course-code" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.educationLevel} idPrefix="desktop-course-educationLevel" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.category} idPrefix="desktop-course-category" /></th>
        <th scope="col"><CatalogColumnFilter {...columnFilters.classType} idPrefix="desktop-course-classType" /></th>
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
  {/snippet}
</RecordCollection>
