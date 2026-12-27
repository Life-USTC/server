import { z } from "zod";
import { courseSchema } from "@/lib/api/schemas/academic-course-response-schemas";
import { campusSchema } from "@/lib/api/schemas/academic-location-response-schemas";
import {
  sectionBaseSchema,
  semesterSchema,
} from "@/lib/api/schemas/academic-section-base-response-schemas";
import { departmentSummarySchema } from "@/lib/api/schemas/academic-teacher-response-schemas";

export const compactDepartmentSchema = departmentSummarySchema
  .pick({
    id: true,
    nameCn: true,
    nameEn: true,
    namePrimary: true,
    nameSecondary: true,
  })
  .strict();

export const compactCourseSchema = courseSchema
  .pick({
    id: true,
    jwId: true,
    code: true,
    nameCn: true,
    nameEn: true,
    namePrimary: true,
    nameSecondary: true,
  })
  .extend({
    categoryLabel: z.string().optional(),
    educationLevelLabel: z.string().optional(),
  })
  .strict();

export const compactCourseReferenceSchema = compactCourseSchema.omit({
  id: true,
});

const compactSemesterFields = semesterSchema.pick({
  id: true,
  jwId: true,
  code: true,
  nameCn: true,
  startDate: true,
  endDate: true,
}).shape;
export const compactSemesterSchema = z.object(compactSemesterFields).strict();
export const compactSemesterLabelSchema = compactSemesterSchema.omit({
  startDate: true,
  endDate: true,
});
export const compactSemesterReferenceSchema = compactSemesterSchema.pick({
  jwId: true,
  code: true,
  nameCn: true,
});

export const compactCampusSchema = campusSchema
  .pick({
    id: true,
    nameCn: true,
    nameEn: true,
    namePrimary: true,
    nameSecondary: true,
  })
  .extend({
    latitude: z.number().nullable().optional(),
    longitude: z.number().nullable().optional(),
  })
  .strict();

export const compactSectionIdentitySchema = sectionBaseSchema
  .pick({
    id: true,
    jwId: true,
    code: true,
    campusId: true,
    openDepartmentId: true,
  })
  .extend({
    course: compactCourseSchema,
    semester: compactSemesterSchema.nullable(),
  });

export const compactSectionWithCampusDepartmentSchema =
  compactSectionIdentitySchema.extend({
    campus: compactCampusSchema
      .omit({ latitude: true, longitude: true })
      .nullable(),
    openDepartment: compactDepartmentSchema.nullable(),
  });
