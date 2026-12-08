<script lang="ts">
import type {
  SectionBasicInfo,
  SectionBasicInfoCopy,
  SectionPrimaryName,
} from "./section-basic-info-types";

export let primaryName: SectionPrimaryName;
export let section: SectionBasicInfo;
export let sectionCopy: SectionBasicInfoCopy;
</script>

{#if section.adminClasses.length > 0}
  <section class="grid gap-1.5 py-3">
    <h2 class="text-sm font-semibold">{sectionCopy.adminClasses}</h2>
    <ul class="grid gap-1.5 text-sm leading-relaxed [overflow-wrap:anywhere]">
      {#each section.adminClasses as adminClass}
        <li class="min-w-0 font-medium">{primaryName(adminClass)}</li>
      {/each}
    </ul>
  </section>
{/if}
