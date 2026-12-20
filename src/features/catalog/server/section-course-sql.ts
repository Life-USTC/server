import { Prisma, type Semester } from "@/generated/prisma/client";
import { type DbDateFields, utcTimestamp } from "@/lib/db/sql-json-dates";

// Select published Course and Section scalars without reading official profiles.
export const restSectionCourseProjection = Prisma.sql`
    CROSS JOIN LATERAL (
      SELECT s.id, s."jwId", s."retiredAt", s.code,
             s."bizTypeId", s.credits, s.period, s."requiredWeeks",
             s."catalogAdminClasses", s."periodsPerWeek", s."timesPerWeek", s."stdCount",
             s."limitCount", s."graduateAndPostgraduate", s."dateTimePlaceText",
             s."dateTimePlacePersonText", s."actualPeriods", s."theoryPeriods",
             s."practicePeriods", s."experimentPeriods", s."machinePeriods",
             s."designPeriods", s."testPeriods", s."scheduleState", s."suggestScheduleWeeks",
             s."suggestScheduleWeekInfo", s."scheduleJsonParams", s."selectedStdCount",
             s.remark, s."scheduleRemark", s."courseId", s."semesterId", s."campusId",
             s."examModeId", s."openDepartmentId", s."teachLanguageId", s."roomTypeId"
    ) projected_section
    CROSS JOIN LATERAL (
      SELECT c.id, c."jwId", c.code, c."categoryId", c."classTypeId", c."classifyId",
             c."educationLevelId", c."gradationId", c."typeId", c."nameCn", c."nameEn"
    ) projected_course
`;

type SectionDates = {
  retiredAt: string | null;
  semester: DbDateFields<Semester, "startDate" | "endDate"> | null;
};

export function restoreSectionDates<T extends SectionDates>(raw: T) {
  const { semester, retiredAt, ...section } = raw;
  return {
    ...section,
    retiredAt: utcTimestamp(retiredAt),
    semester: semester && {
      ...semester,
      startDate: semester.startDate ? new Date(semester.startDate) : null,
      endDate: semester.endDate ? new Date(semester.endDate) : null,
    },
  };
}
