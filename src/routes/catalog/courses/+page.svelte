<script lang="ts">
import CatalogListPage from "@/features/catalog/components/CatalogListPage.svelte";
import CoursesResults from "@/features/catalog/components/CoursesResults.svelte";
import { catalogColumnFilters } from "@/features/catalog/components/catalog-column-filters";
import { buildCourseFilterOptions } from "@/features/catalog/lib/courses-page-view-model";
import { createCatalogList } from "@/features/catalog/lib/create-catalog-list";
import { activeTableFilters, type TableFilterField } from "@/lib/table-filters";
import { formatMessage } from "@/shared/lib/format-message";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const { endless, draft } = createCatalogList(
  () => data,
  (row) => row.jwId,
);
const formId = "course-filters";
const commonLabels = $derived(data.labels.common);
const courseLabels = $derived(data.labels.courses);
const filterOptions = $derived(buildCourseFilterOptions(data.filterOptions));
const fields = $derived<Record<string, TableFilterField>>({
  name: { name: "name", label: courseLabels.courseName },
  code: { name: "code", label: courseLabels.courseCode },
  educationLevel: {
    name: "educationLevelId",
    label: courseLabels.educationLevel,
    options: filterOptions.educationLevelOptions,
  },
  category: {
    name: "categoryId",
    label: courseLabels.category,
    options: filterOptions.categoryOptions,
  },
  classType: {
    name: "classTypeId",
    label: courseLabels.classType,
    options: filterOptions.classTypeOptions,
  },
});
const columnFilters = $derived(
  catalogColumnFilters(fields, {
    values: draft.values,
    onchange: draft.update,
    labels: commonLabels.tableFilters,
    formId,
  }),
);
const activeFilters = $derived(
  activeTableFilters(
    "/catalog/courses",
    data.filters,
    [{ name: "search", label: commonLabels.search }, ...Object.values(fields)],
    commonLabels.tableFilters,
  ),
);
const description = $derived(
  data.filters.search
    ? formatMessage(courseLabels.searchFor, { query: data.filters.search })
    : courseLabels.subtitle,
);
</script>

<CatalogListPage
  title={courseLabels.title}
  {endless} {commonLabels} {activeFilters}
  clearHref="/catalog/courses" filterTitle={courseLabels.summary.filters}
  searchLabel={courseLabels.searchLabel} searchPlaceholder={courseLabels.searchPlaceholder}
  {draft} {formId} {columnFilters}
>
  <CoursesResults {columnFilters} {description} {courseLabels} rows={endless.items} />
</CatalogListPage>
