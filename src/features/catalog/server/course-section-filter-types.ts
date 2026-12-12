import type { IntegerFilter } from "@/lib/query-filter-helpers";

type CourseSelections = {
  categoryIds?: number[];
  classTypeIds?: number[];
  educationLevelIds?: number[];
};

export type CourseListFilters = CourseSelections & {
  name?: string;
  code?: string;
  search?: string | null;
  educationLevelId?: IntegerFilter;
  categoryId?: IntegerFilter;
  classTypeId?: IntegerFilter;
};

export type SectionListFilters = CourseSelections & {
  semesterIds?: number[];
  campusIds?: number[];
  departmentIds?: number[];
  courseId?: IntegerFilter;
  courseJwId?: IntegerFilter;
  semesterId?: IntegerFilter;
  semesterJwId?: IntegerFilter;
  campusId?: IntegerFilter;
  departmentId?: IntegerFilter;
  categoryId?: IntegerFilter;
  educationLevelId?: IntegerFilter;
  classTypeId?: IntegerFilter;
  courseName?: string;
  stdCount?: string | number;
  stdCountOp?: string;
  stdCountMax?: string | number;
  limitCount?: string | number;
  limitCountOp?: string;
  limitCountMax?: string | number;
  teacherCount?: string | number;
  teacherCountOp?: string;
  teacherCountMax?: string | number;
  creditsOp?: string;
  creditsMax?: string | number;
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
