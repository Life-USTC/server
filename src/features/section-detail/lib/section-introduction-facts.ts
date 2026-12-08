import type { OfficialAcademicProfile } from "@/features/catalog/lib/official-academic-profile";
import type { SectionPrimaryName } from "../components/section-basic-info-types";
import type { SectionDetailSection } from "./section-detail-controller-types";

export function sectionIntroductionFacts(
  section: SectionDetailSection,
  official: OfficialAcademicProfile | null | undefined,
  primaryName: SectionPrimaryName,
  notAvailable: string,
) {
  const campus = primaryName(section.campus);
  const credits = section.credits ?? official?.credits;
  const assessmentModes = [
    ...new Set(
      [
        primaryName(section.examMode).trim(),
        ...section.exams.map((exam) => exam.examMode?.trim()),
      ].filter(Boolean),
    ),
  ].join(" · ");
  const assessment = assessmentModes || official?.assessment?.trim();
  const grading = official?.grading?.trim();
  const enrollment =
    section.stdCount != null || section.limitCount != null
      ? `${section.stdCount ?? notAvailable} / ${section.limitCount ?? notAvailable}`
      : null;
  const displayedFacts = {
    credits,
    assessment,
    grading,
    hours: section.period,
    department: primaryName(section.openDepartment),
    language: primaryName(section.teachLanguage),
  };
  const repeatedOfficialFacts = (
    Object.keys(displayedFacts) as (keyof typeof displayedFacts)[]
  ).filter((key) => {
    const value = displayedFacts[key];
    const source = official?.[key];
    if (value == null || source == null || value === "") return false;
    return typeof source === "string"
      ? source.trim() === value
      : source === value;
  });

  return {
    campus,
    credits,
    assessment,
    grading,
    enrollment,
    repeatedOfficialFacts,
  };
}
