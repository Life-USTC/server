<script lang="ts">
import {
  detailDefinitionListClass,
  detailDefinitionTermClass,
} from "#lib/components/detail-definition-list.js";
import {
  type CatalogNamed,
  catalogPrimaryName as primaryName,
} from "@/features/catalog/lib/catalog-list-display";
import type {
  CourseDetailCopy,
  CourseDetailCourse,
} from "./catalog-detail-component-types";
export let copy: CourseDetailCopy;
export let course: CourseDetailCourse;
</script>

{#snippet fact(label: string, item: CatalogNamed | null | undefined)}
  {#if item}
    <dt class={detailDefinitionTermClass}>{label}</dt>
    <dd class="m-0 min-w-0 font-medium">{primaryName(item)}</dd>
  {/if}
{/snippet}

<div data-detail-identity>
  <dl class={detailDefinitionListClass} >
    {@render fact(copy.course.level, course.educationLevel)}
    {@render fact(copy.course.category, course.category)}
  </dl>
</div>
<dl class={detailDefinitionListClass} >
  {@render fact(copy.courseDetail.classType, course.classType)}
  {@render fact(copy.courseDetail.courseType, course.type)}
</dl>
