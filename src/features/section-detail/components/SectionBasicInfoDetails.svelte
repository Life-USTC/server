<script lang="ts">
import type { sectionIntroductionFacts } from "../lib/section-introduction-facts";
import type {
  SectionBasicInfo,
  SectionBasicInfoCopy,
  SectionCommonInfoCopy,
  SectionPrimaryName,
} from "./section-basic-info-types";

let {
  commonCopy,
  facts,
  locale,
  primaryName,
  section,
  sectionCopy,
  yesNo,
  periodDetailRows,
}: {
  commonCopy: SectionCommonInfoCopy;
  facts: ReturnType<typeof sectionIntroductionFacts>;
  locale: string;
  primaryName: SectionPrimaryName;
  section: SectionBasicInfo;
  sectionCopy: SectionBasicInfoCopy;
  yesNo: (value: boolean | null | undefined) => string;
  periodDetailRows: Array<[string, number]>;
} = $props();
const teachingRoles = $derived(
  [
    ...new Set(
      (section.teacherAssignments ?? [])
        .map(
          ({ teacherLessonType: type, role }) =>
            (locale === "en-us"
              ? type?.nameEn || type?.nameCn
              : type?.nameCn || type?.nameEn) || role,
        )
        .filter(Boolean),
    ),
  ].join(" · "),
);
type Fact = [string, string | number | null | undefined];
function availableFacts(rows: Fact[]) {
  return rows.filter(([, value]) => value != null && value !== "");
}
const summary = $derived(
  availableFacts([
    [sectionCopy.campus, facts.campus],
    [sectionCopy.credits, facts.credits],
    [sectionCopy.assessmentMode, facts.assessment],
    [sectionCopy.gradingScheme, facts.grading],
    [sectionCopy.summaryCapacityMeta, facts.enrollment],
  ]),
);
const details = $derived(
  availableFacts([
    [
      sectionCopy.adminClasses,
      section.adminClasses
        .map(primaryName)
        .filter(Boolean)
        .join(locale === "en-us" ? ", " : "、"),
    ],
    [sectionCopy.department, primaryName(section.openDepartment)],
    [sectionCopy.teachLanguage, primaryName(section.teachLanguage)],
    [
      commonCopy.undergraduateGraduate,
      section.graduateAndPostgraduate == null
        ? null
        : yesNo(section.graduateAndPostgraduate),
    ],
    [sectionCopy.totalPeriods, section.period],
    [sectionCopy.actualPeriods, section.actualPeriods],
    [sectionCopy.timesPerWeek, section.timesPerWeek],
    [sectionCopy.periodsPerWeek, section.periodsPerWeek],
    ...periodDetailRows,
    [sectionCopy.roomType, primaryName(section.roomType)],
    [sectionCopy.teachingRole, teachingRoles],
    [sectionCopy.remark, section.remark?.trim()],
    [sectionCopy.scheduleRemark, section.scheduleRemark?.trim()],
  ]),
);
</script>

{#snippet factTable(rows: Fact[])}
  <dl class="grid gap-x-8 border-t text-sm @min-[40rem]/section-context:grid-cols-2">
    {#each rows as [label, value] (label)}
      <div class="academic-fact-row grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 last:border-b-0" class:col-span-full={label === sectionCopy.remark || label === sectionCopy.scheduleRemark}>
        <dt class="text-muted-foreground [overflow-wrap:anywhere]">{label}</dt>
        <dd class="whitespace-pre-wrap tabular-nums [overflow-wrap:anywhere]">{value}</dd>
      </div>
    {/each}
  </dl>
{/snippet}

{#if summary.length}
  {@render factTable(summary)}
{/if}
{#if details.length}
  <details id="overview" class="scroll-mt-4">
    <summary>{sectionCopy.moreSectionFacts}</summary>
    {@render factTable(details)}
  </details>
{/if}
