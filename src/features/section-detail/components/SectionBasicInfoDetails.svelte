<script lang="ts">
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { page } from "$app/state";
import type {
  SectionBasicInfo,
  SectionBasicInfoCopy,
  SectionCommonInfoCopy,
  SectionPrimaryName,
} from "./section-basic-info-types";

export let commonCopy: SectionCommonInfoCopy;
export let notAvailable: string;
export let primaryName: SectionPrimaryName;
export let section: SectionBasicInfo & {
  exams: Array<{ examMode?: string | null }>;
};
export let sectionCopy: SectionBasicInfoCopy;
export let yesNo: (value: boolean | null | undefined) => string;
export let periodDetailRows: Array<[string, number]>;
$: assessmentModes = [
  ...new Set(
    [
      primaryName(section.examMode),
      ...section.exams.map((exam) => exam.examMode?.trim()),
    ].filter(Boolean),
  ),
].join(" · ");
$: teachingRoles = [
  ...new Set(
    (section.teacherAssignments ?? [])
      .map(
        ({ teacherLessonType: type, role }) =>
          (page.data.locale === "en-us"
            ? type?.nameEn || type?.nameCn
            : type?.nameCn || type?.nameEn) || role,
      )
      .filter(Boolean),
  ),
].join(" · ");
type Fact = [string, string | number | null | undefined];
$: fields = [
  [sectionCopy.sectionCode, section.code],
  [
    sectionCopy.semester,
    section.semester?.nameCn
      ? formatSemesterName(page.data.locale ?? "zh-cn", section.semester.nameCn)
      : notAvailable,
  ],
  [sectionCopy.campus, primaryName(section.campus) || notAvailable],
  [sectionCopy.credits, section.credits ?? notAvailable],
  [
    sectionCopy.summaryCapacityMeta,
    section.stdCount != null || section.limitCount != null
      ? `${section.stdCount ?? notAvailable} / ${section.limitCount ?? notAvailable}`
      : notAvailable,
  ],
  [sectionCopy.department, primaryName(section.openDepartment)],
  [sectionCopy.teachLanguage, primaryName(section.teachLanguage)],
  [commonCopy.undergraduateGraduate, yesNo(section.graduateAndPostgraduate)],
  [sectionCopy.totalPeriods, section.period],
  [sectionCopy.actualPeriods, section.actualPeriods],
  [sectionCopy.timesPerWeek, section.timesPerWeek],
  [sectionCopy.periodsPerWeek, section.periodsPerWeek],
  ...periodDetailRows.map(([label, value]): Fact => [label, value]),
  [sectionCopy.roomType, primaryName(section.roomType)],
  [sectionCopy.teachingRole, teachingRoles],
  [sectionCopy.assessmentMode, assessmentModes],
  [sectionCopy.remark, section.remark?.trim() || notAvailable],
  [sectionCopy.scheduleRemark, section.scheduleRemark?.trim()],
] satisfies Fact[];
</script>

<dl class="grid gap-x-8 border-t text-sm @2xl/detail:grid-cols-2">
  {#each fields as [label, value]}
    {#if value != null && value !== ""}
      <div class="academic-fact-row" class:col-span-full={label === sectionCopy.remark || label === sectionCopy.scheduleRemark}>
        <dt class="text-muted-foreground">{label}</dt>
        <dd class:font-mono={label === sectionCopy.sectionCode} class="whitespace-pre-wrap tabular-nums [overflow-wrap:anywhere]">{value}</dd>
      </div>
    {/if}
  {/each}
</dl>
