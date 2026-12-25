import type {
  loadCourseDetailPage,
  loadTeacherDetailPage,
} from "../server/catalog-detail-page-server";

export type CoursePage = Awaited<ReturnType<typeof loadCourseDetailPage>>;
export type TeacherPage = Awaited<ReturnType<typeof loadTeacherDetailPage>>;

export type CourseDetailCopy = CoursePage["copy"];
export type TeacherDetailCopy = TeacherPage["copy"];
export type CourseDetailCourse = CoursePage["course"];
export type TeacherDetailTeacher = TeacherPage["teacher"];
