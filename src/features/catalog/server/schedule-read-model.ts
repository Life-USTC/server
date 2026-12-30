import { SECTION_SCHEDULE_MAX_LIMIT } from "@/features/catalog/lib/catalog-list-query";
import {
  buildScheduleDateWhere,
  buildScheduleListWhere,
  type ScheduleListFilters,
} from "@/features/catalog/lib/schedule-filters";
import {
  scheduleTeacherSelect,
  sectionPublicContextSelect,
} from "@/features/catalog/server/academic-query-includes";
import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  scheduleEntrySchema,
  sectionScheduleEntrySchema,
  sectionScheduleWithContextSchema,
} from "@/lib/api/schemas/schedule-response-schema-core";
import { getPrisma } from "@/lib/db/prisma";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { paginatedQuery } from "@/lib/query-pagination";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import { serializeScheduleGroupTimeFields } from "@/shared/lib/schedule-serialization";
import {
  toCampusDto,
  toCourseBaseDto,
  toSectionBaseDto,
  toSectionPublicContextDto,
  toSectionSemesterDto,
} from "./academic-summary-dto-mappers";
import { cachedCatalogListRead } from "./catalog-list-cache";

const sectionScheduleInclude = {
  room: {
    include: {
      building: {
        include: {
          campus: true,
        },
      },
      roomType: true,
    },
  },
  teacherParticipations: {
    select: {
      periods: true,
      exerciseClass: true,
      teacher: { select: scheduleTeacherSelect },
    },
    orderBy: { teacherId: "asc" },
  },
  scheduleGroup: true,
} as const satisfies Prisma.ScheduleInclude;

type SectionScheduleRecord = Prisma.ScheduleGetPayload<{
  include: typeof sectionScheduleInclude;
}>;

const publicScheduleInclude = {
  ...sectionScheduleInclude,
  section: { include: { course: true, semester: true } },
} as const satisfies Prisma.ScheduleInclude;

type PublicScheduleRecord = Prisma.ScheduleGetPayload<{
  include: typeof publicScheduleInclude;
}>;

function toScheduleBaseDto(input: SectionScheduleRecord) {
  return {
    id: input.id,
    periods: input.periods,
    date: input.date ? toShanghaiIsoString(input.date) : null,
    weekday: input.weekday,
    startTime: String(input.startTime)
      .padStart(4, "0")
      .replace(/(\d{2})(\d{2})/, "$1:$2"),
    endTime: String(input.endTime)
      .padStart(4, "0")
      .replace(/(\d{2})(\d{2})/, "$1:$2"),
    experiment: input.experiment,
    customPlace: input.customPlace,
    lessonType: input.lessonType,
    weekIndex: input.weekIndex,
    exerciseClass: input.exerciseClass,
    startUnit: input.startUnit,
    endUnit: input.endUnit,
    roomId: input.roomId,
    sectionId: input.sectionId,
    scheduleGroupId: input.scheduleGroupId,
  };
}

export function toScheduleRoomDto(
  input: NonNullable<SectionScheduleRecord["room"]>,
  locale: AppLocale,
) {
  return {
    id: input.id,
    jwId: input.jwId,
    ...toLocalizedNameDto(input, locale),
    code: input.code,
    floor: input.floor,
    virtual: input.virtual,
    seatsForSection: input.seatsForSection,
    remark: input.remark,
    seats: input.seats,
    buildingId: input.buildingId,
    roomTypeId: input.roomTypeId,
    building: input.building
      ? {
          id: input.building.id,
          jwId: input.building.jwId,
          ...toLocalizedNameDto(input.building, locale),
          code: input.building.code,
          campusId: input.building.campusId,
          campus: toCampusDto(input.building.campus, locale),
        }
      : null,
    roomType: input.roomType
      ? {
          id: input.roomType.id,
          jwId: input.roomType.jwId,
          ...toLocalizedNameDto(input.roomType, locale),
          code: input.roomType.code,
        }
      : null,
  };
}

function toScheduleTeacherDto(
  input: SectionScheduleRecord["teacherParticipations"][number]["teacher"],
  locale: AppLocale,
) {
  return {
    id: input.id,
    jwId: input.jwId,
    personId: input.personId,
    code: input.code,
    ...toLocalizedNameDto(input, locale),
    department: input.department
      ? {
          id: input.department.id,
          code: input.department.code,
          isCollege: input.department.isCollege,
          ...toLocalizedNameDto(input.department, locale),
        }
      : null,
  };
}

function toScheduleGroupDto(input: SectionScheduleRecord["scheduleGroup"]) {
  return {
    id: input.id,
    jwId: input.jwId,
    no: input.no,
    limitCount: input.limitCount,
    stdCount: input.stdCount,
    actualPeriods: input.actualPeriods,
    isDefault: input.isDefault,
    sectionId: input.sectionId,
  };
}

function buildSectionScheduleEntryDto(
  input: SectionScheduleRecord,
  locale: AppLocale,
) {
  const teacherParticipations = input.teacherParticipations.map(
    ({ teacher, periods, exerciseClass }) => ({
      teacher: toScheduleTeacherDto(teacher, locale),
      periods,
      exerciseClass,
    }),
  );
  return {
    ...toScheduleBaseDto(input),
    room: input.room ? toScheduleRoomDto(input.room, locale) : null,
    teachers: teacherParticipations.map(({ teacher }) => teacher),
    teacherParticipations,
    scheduleGroup: toScheduleGroupDto(input.scheduleGroup),
  };
}

/** Shared construction for schedule DTOs. Callers validate the final shape. */
type PublishedSection = Omit<
  PublicScheduleRecord["section"],
  "officialProfile" | "course"
> & {
  course: Omit<
    PublicScheduleRecord["section"]["course"],
    "officialProfile" | "officialCatalogOnly"
  >;
};

export function buildScheduleEntryDto(
  input: SectionScheduleRecord & { section: PublishedSection },
  locale: AppLocale,
) {
  return {
    ...buildSectionScheduleEntryDto(input, locale),
    section: {
      ...toSectionBaseDto(input.section),
      course: toCourseBaseDto(input.section.course, locale),
      semester: toSectionSemesterDto(input.section.semester),
    },
  };
}

export async function listPublicSchedules(input: {
  filters: ScheduleListFilters;
  locale?: AppLocale;
  page: number;
  pageSize?: number;
}) {
  const locale = input.locale ?? DEFAULT_LOCALE;
  return cachedCatalogListRead({
    filters: input.filters,
    kind: "schedules",
    locale,
    pagination: { page: input.page, pageSize: input.pageSize ?? 20 },
    shape: "catalog",
    load: async () => {
      const prisma = getPrisma(locale);
      const where = buildScheduleListWhere(input.filters, {
        excludeRetiredSections: true,
      });
      const result = await paginatedQuery(
        (skip, take) =>
          prisma.schedule.findMany({
            where,
            skip,
            take,
            include: publicScheduleInclude,
            orderBy: [{ date: "asc" }, { startTime: "asc" }, { id: "asc" }],
          }),
        () => prisma.schedule.count({ where }),
        input.page,
        input.pageSize,
      );

      return {
        ...result,
        data: result.data.map((schedule) =>
          scheduleEntrySchema.parse(buildScheduleEntryDto(schedule, locale)),
        ),
      };
    },
  });
}

export async function getSectionSchedulesByJwId(input: {
  dateFrom?: Date;
  dateTo?: Date;
  includeSection?: boolean;
  limit?: number;
  locale?: AppLocale;
  pagination?: { page: number; pageSize: number };
  sectionJwId: number;
}) {
  const pagination = input.pagination
    ? normalizePagination(input.pagination)
    : undefined;
  const dateWhere = buildScheduleDateWhere(input);
  const locale = input.locale ?? DEFAULT_LOCALE;
  const sectionWithSchedules = await getPrisma(locale).section.findUnique({
    where: { jwId: input.sectionJwId },
    select: {
      ...sectionPublicContextSelect,
      _count: pagination
        ? { select: { schedules: { where: dateWhere } } }
        : undefined,
      schedules: {
        where: dateWhere,
        include: sectionScheduleInclude,
        orderBy: [{ date: "asc" }, { startTime: "asc" }, { id: "asc" }],
        skip: pagination?.skip,
        take: pagination?.pageSize ?? input.limit ?? SECTION_SCHEDULE_MAX_LIMIT,
      },
    },
  });

  if (!sectionWithSchedules) return { found: false as const };

  const {
    schedules: rawSchedules,
    _count,
    ...rawSection
  } = sectionWithSchedules;
  const section = toSectionPublicContextDto(rawSection, locale);
  const schedules = rawSchedules.map((schedule) => {
    const dto = buildSectionScheduleEntryDto(schedule, locale);
    return input.includeSection
      ? sectionScheduleWithContextSchema.parse({ ...dto, section })
      : sectionScheduleEntrySchema.parse(dto);
  });

  return {
    found: true as const,
    section,
    schedules,
    ...(pagination
      ? {
          pagination: buildPaginatedResponse(
            schedules,
            pagination.page,
            pagination.pageSize,
            _count.schedules,
          ).pagination,
        }
      : {}),
  };
}

export async function getSectionScheduleGroupsByJwId(input: {
  locale?: AppLocale;
  sectionJwId: number;
}) {
  const section = await getPrisma(
    input.locale ?? DEFAULT_LOCALE,
  ).section.findUnique({
    where: { jwId: input.sectionJwId },
    // `scheduleGroupsResponseSchema` carries groups and their meetings only;
    // an `include` would also ship every Section scalar, JSON blobs included.
    select: {
      scheduleGroups: {
        include: {
          schedules: {
            take: SECTION_SCHEDULE_MAX_LIMIT,
            orderBy: [{ date: "asc" }, { startTime: "asc" }, { id: "asc" }],
          },
        },
        orderBy: [{ isDefault: "desc" }, { no: "asc" }],
      },
    },
  });

  if (!section) return { found: false as const };

  return {
    found: true as const,
    scheduleGroups: section.scheduleGroups.map(
      serializeScheduleGroupTimeFields,
    ),
  };
}
