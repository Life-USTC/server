<script lang="ts">
import { formatSemesterName } from "@/lib/text/format-semester-name";
import type {
  SectionBasicInfo,
  SectionBasicInfoCopy,
  SectionPrimaryName,
  SectionRelatedSummary,
} from "./section-basic-info-types";

let {
  locale,
  primaryName,
  section,
  sectionCopy,
}: {
  locale: string;
  primaryName: SectionPrimaryName;
  section: SectionBasicInfo;
  sectionCopy: SectionBasicInfoCopy;
} = $props();

const truncated = $derived(
  section.otherCourseSectionCount > section.otherCourseSections.length,
);
const semesters = $derived.by(() => {
  // Group consecutive labels so repeated names cannot reorder the ranked preview.
  const groups: { term: string; offerings: SectionRelatedSummary[] }[] = [];
  for (const related of section.otherCourseSections) {
    const term = related.semester?.nameCn ?? "";
    const last = groups.at(-1);
    if (last?.term === term) last.offerings.push(related);
    else groups.push({ term, offerings: [related] });
  }
  return groups;
});
</script>

<details id="other-sections">
  <summary>
    {sectionCopy.otherSections}
    <span class="ms-1 font-normal tabular-nums text-muted-foreground">
      {#if truncated}{section.otherCourseSections.length}/{/if}{section.otherCourseSectionCount}
    </span>
  </summary>
  <div class="grid gap-2 text-sm [overflow-wrap:anywhere]">
    {#each semesters as { term, offerings } (offerings[0].jwId)}
      {@const semester = term ? formatSemesterName(locale, term) : sectionCopy.noSemester}
      <div class="grid min-w-0 items-baseline gap-x-4 @min-[32rem]/section-context:grid-cols-[9rem_minmax(0,1fr)]">
        <h3 class="font-medium text-muted-foreground">{semester}</h3>
        <ul class="grid min-w-0">
          {#each offerings as related (related.jwId)}
            {@const teachers = (related.teachers ?? []).map(primaryName).filter(Boolean).join(locale === "en-us" ? ", " : "、")}
            <li class="min-w-0">
              <a
                class="group -ms-2 flex min-h-8 scroll-my-4 flex-wrap content-center items-baseline gap-x-3 rounded-md px-2 py-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                href={`/catalog/sections/${related.jwId}`}
              >
                <span class="sr-only">{semester} </span>
                <span class="font-mono text-primary-text underline-offset-4 group-hover:underline">{related.code || sectionCopy.notAvailable}</span>
                {#if teachers}<span>{teachers}</span>{/if}
              </a>
            </li>
          {/each}
        </ul>
      </div>
    {/each}
    {#if truncated}
      <a class="w-fit py-2 font-medium text-primary-text underline-offset-4 hover:underline" href={`/catalog/courses/${section.course.jwId}/sections`}>{sectionCopy.viewAllCourseSections}</a>
    {/if}
  </div>
</details>
