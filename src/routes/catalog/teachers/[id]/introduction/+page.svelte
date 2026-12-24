<script lang="ts">
import CatalogDetailPage from "@/features/catalog/components/CatalogDetailPage.svelte";
import TeacherDetailBasicInfo from "@/features/catalog/components/TeacherDetailBasicInfo.svelte";
import LazyDescriptionCard from "@/features/descriptions/components/LazyDescriptionCard.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<CatalogDetailPage header={data.header}>
  <section id="introduction" data-detail-tab="introduction" class="grid min-w-0 scroll-mt-4 gap-6">
    <TeacherDetailBasicInfo copy={data.copy} teacher={data.teacher} />
    {#key `description:teacher:${data.teacher.id}`}
      <LazyDescriptionCard
        targetType="teacher"
        targetId={data.teacher.id}
        initialData={data.descriptionData}
        locale={data.locale}
        copy={data.copy.descriptions}
        heading={data.copy.descriptions.title}
      />
    {/key}
  </section>
</CatalogDetailPage>
