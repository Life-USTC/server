import type { IntegerFilter } from "@/lib/query-filter-helpers";

export type CourseListFilters = {
  name?: string;
  code?: string;
  search?: string | null;
  educationLevelId?: IntegerFilter;
  categoryId?: IntegerFilter;
  classTypeId?: IntegerFilter;
};

export type SectionListFilters = {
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
  stdCount?: string;
  stdCountOp?: string;
  stdCountMax?: string;
  limitCount?: string;
  limitCountOp?: string;
  limitCountMax?: string;
  teacherCount?: string;
  teacherCountOp?: string;
  teacherCountMax?: string;
  creditsOp?: string;
  creditsMax?: string;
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
