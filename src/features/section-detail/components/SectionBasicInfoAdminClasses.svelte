<script lang="ts">
import type {
  SectionBasicInfo,
  SectionBasicInfoCopy,
  SectionPrimaryName,
} from "./section-basic-info-types";

let {
  primaryName,
  section,
  sectionCopy,
}: {
  primaryName: SectionPrimaryName;
  section: SectionBasicInfo;
  sectionCopy: SectionBasicInfoCopy;
} = $props();
</script>

{#if section.adminClasses.length > 0}
  <section class="grid min-w-0 items-baseline gap-x-4 gap-y-1.5 @min-[28rem]/section-context:grid-cols-[8rem_minmax(0,1fr)]">
    <h3 class="text-sm font-semibold">{sectionCopy.adminClasses}</h3>
    <ul class="flex flex-wrap gap-x-4 gap-y-1.5 text-sm leading-relaxed [overflow-wrap:anywhere]">
      {#each section.adminClasses as adminClass (adminClass)}
        <li class="min-w-0 font-medium">{primaryName(adminClass)}</li>
      {/each}
    </ul>
  </section>
{/if}
