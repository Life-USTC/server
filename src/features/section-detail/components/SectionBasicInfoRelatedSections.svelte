<script lang="ts">
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { page as routePage } from "$app/state";
import type {
  SectionBasicInfo,
  SectionBasicInfoCopy,
  SectionPrimaryName,
} from "./section-basic-info-types";

interface Props {
  primaryName: SectionPrimaryName;
  section: SectionBasicInfo;
  sectionCopy: SectionBasicInfoCopy;
}

let { primaryName, section, sectionCopy }: Props = $props();

let locale = $derived(routePage.data.locale ?? "zh-cn");
</script>


<section class="grid gap-1">
  <h2 class="text-sm font-semibold">
    {sectionCopy.otherSections}
    {#if section.otherCourseSectionCount > section.otherCourseSections.length}
      <span class="text-muted-foreground font-normal">
        ({section.otherCourseSections.length}/{section.otherCourseSectionCount})
      </span>
    {/if}
  </h2>
  <ul class="-ms-2 grid text-sm [overflow-wrap:anywhere]">
    {#each section.otherCourseSections as related (related.jwId)}
      {@const semester = related.semester?.nameCn}
      {@const code = related.code || related.jwId}
      {@const teachers = (related.teachers ?? []).map(primaryName).filter(Boolean).join(locale === 'en-us' ? ', ' : '、')}
      <li class="min-w-0">
        <a
          class="group flex min-h-10 flex-wrap content-center items-baseline gap-x-2 gap-y-0.5 rounded-md px-2 py-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring md:min-h-7 @max-[18rem]/related:grid"
          href={`/catalog/sections/${related.jwId}`}
        >
          <span class="font-medium text-primary-text underline-offset-4 group-hover:underline">{semester ? formatSemesterName(locale, semester) : code}</span>
          {#if teachers || semester}
            <span class="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
              {#if teachers}<span>{teachers}</span>{/if}
              {#if semester}<span class="font-mono">{code}</span>{/if}
            </span>
          {/if}
        </a>
      </li>
    {/each}
  </ul>
</section>
