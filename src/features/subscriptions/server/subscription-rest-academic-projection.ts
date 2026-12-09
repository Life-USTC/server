import { Prisma } from "@/generated/prisma/client";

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
