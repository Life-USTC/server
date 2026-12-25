<script lang="ts">
import CatalogDetailPage from "@/features/catalog/components/CatalogDetailPage.svelte";
import CourseDetailBasicInfo from "@/features/catalog/components/CourseDetailBasicInfo.svelte";
import OfficialAcademicProfile from "@/features/catalog/components/OfficialAcademicProfile.svelte";
import LazyDescriptionCard from "@/features/descriptions/components/LazyDescriptionCard.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<CatalogDetailPage header={data.header}>
  <section id="introduction" data-detail-tab="introduction" class="grid min-w-0 scroll-mt-4 gap-6">
    <CourseDetailBasicInfo copy={data.copy} course={data.course} />
    {#if data.officialProfile}
      <OfficialAcademicProfile profile={data.officialProfile} locale={data.locale} kind="course" />
    {/if}
    {#key `description:course:${data.course.id}`}
      <LazyDescriptionCard
        targetType="course"
        targetId={data.course.id}
        initialData={data.descriptionData}
        locale={data.locale}
        copy={data.copy.descriptions}
        heading={data.copy.courseDetail.tabs.description}
      />
    {/key}
  </section>
</CatalogDetailPage>
