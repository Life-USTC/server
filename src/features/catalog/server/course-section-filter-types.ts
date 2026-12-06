import type { IntegerFilter } from "@/lib/query-filter-helpers";
import type {
  CourseAdvancedFilters,
  SectionAdvancedFilters,
} from "../lib/catalog-advanced-filters";

export type CourseListFilters = CourseAdvancedFilters & {
  search?: string | null;
  educationLevelId?: IntegerFilter;
  categoryId?: IntegerFilter;
  classTypeId?: IntegerFilter;
};

export type SectionListFilters = Omit<
  SectionAdvancedFilters,
  "credits" | "teacher" | "courseCode" | "sectionCode" | "sort" | "order"
> & {
  courseId?: IntegerFilter;
  courseJwId?: IntegerFilter;
  semesterId?: IntegerFilter;
  semesterJwId?: IntegerFilter;
  campusId?: IntegerFilter;
  departmentId?: IntegerFilter;
  categoryId?: IntegerFilter;
  educationLevelId?: IntegerFilter;
  classTypeId?: IntegerFilter;
  teacherId?: IntegerFilter;
  teacherCode?: string | null;
  teacher?: string | null;
  courseCode?: string | null;
  sectionCode?: string | null;
  credits?: number | string | null;
  sort?: string | null;
  order?: string | null;
  ids?: number[] | string | null;
  jwIds?: number[] | string | null;
  search?: string | null;
};
