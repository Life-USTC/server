import { localizedCourseBaseSchema } from "./academic-course-response-schemas";
import {
  sectionBaseSchema,
  semesterSchema,
} from "./academic-section-base-response-schemas";

export const sectionCourseSemesterSchema = sectionBaseSchema.extend({
  course: localizedCourseBaseSchema,
  semester: semesterSchema.nullable(),
});
