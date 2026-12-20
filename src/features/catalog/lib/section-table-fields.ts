import type { SectionListOptionSource } from "@/features/catalog/components/catalog-section-list-types";
import { catalogPrimaryName as primaryName } from "@/features/catalog/lib/catalog-list-display";
import { subscriptionKinds } from "@/features/subscriptions/lib/subscription-kinds";
import type { TableFilterField } from "@/lib/table-filters";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import type messages from "../../../../messages/en-us.json";

type Options = {
  semesters: { id: number; nameCn: string }[];
  campuses: SectionListOptionSource[];
  departments: SectionListOptionSource[];
  categories: SectionListOptionSource[];
  educationLevels: SectionListOptionSource[];
  classTypes: SectionListOptionSource[];
};

/** The same names and numeric operators describe the source on a teacher page. */
export function sectionTableFields(
  filterOptions: Options,
  sectionLabels: typeof messages.sections,
  locale: string,
  role?: typeof messages.subscriptions.kindEditor,
) {
  const options = (items: SectionListOptionSource[]) =>
    items.map((item) => ({ value: String(item.id), label: primaryName(item) }));
  const fields: Record<string, TableFilterField[]> = {
    semester: [
      {
        name: "semesterId",
        label: sectionLabels.semester,
        options: filterOptions.semesters.map((semester) => ({
          value: String(semester.id),
          label: formatSemesterName(locale, semester.nameCn),
        })),
      },
    ],
    course: [{ name: "courseName", label: sectionLabels.courseName }],
    code: [{ name: "sectionCode", label: sectionLabels.sectionCode }],
    teacher: [{ name: "teacher", label: sectionLabels.teachers }],
    credits: [
      {
        name: "credits",
        label: sectionLabels.credits,
        type: "number",
        min: 0,
        step: "any",
      },
    ],
    capacity: [
      {
        name: "stdCount",
        label: sectionLabels.enrolled,
        type: "number",
        min: 0,
        step: 1,
      },
      {
        name: "limitCount",
        label: sectionLabels.enrollmentLimit,
        type: "number",
        min: 0,
        step: 1,
      },
    ],
    campus: [
      {
        name: "campusId",
        label: sectionLabels.campus,
        options: options(filterOptions.campuses),
      },
    ],
  };
  const extraFields: TableFilterField[] = [
    {
      name: "teacherCount",
      label: sectionLabels.teacherCount,
      type: "number",
      min: 0,
      step: 1,
    },
    { name: "courseCode", label: sectionLabels.courseCode },
    {
      name: "departmentId",
      label: sectionLabels.department,
      options: options(filterOptions.departments),
    },
    {
      name: "categoryId",
      label: sectionLabels.category,
      options: options(filterOptions.categories),
    },
    {
      name: "educationLevelId",
      label: sectionLabels.educationLevel,
      options: options(filterOptions.educationLevels),
    },
    {
      name: "classTypeId",
      label: sectionLabels.classType,
      options: options(filterOptions.classTypes),
    },
  ];

  if (role)
    extraFields.unshift({
      name: "kind",
      label: role.title,
      options: subscriptionKinds.map((value) => ({
        value,
        label: role[value],
      })),
    });
  return { fields, extraFields };
}
