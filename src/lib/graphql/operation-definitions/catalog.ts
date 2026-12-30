import type { PersistedGraphqlOperationDefinition } from "../operation-types";
import {
  busRouteFields,
  courseFields,
  pageInfoFields,
  pageSelection,
  sectionFields,
  semesterFields,
  teacherFields,
  youngEventDetailFields,
  youngEventListFields,
} from "./fragments";
import { fieldQuery } from "./helpers";

const historyFields = /* GraphQL */ `
  items {
    id jwId code credits stdCount limitCount retiredAt
    course { id jwId code namePrimary nameSecondary }
    semester { id jwId code nameCn }
    campus { id jwId code namePrimary nameSecondary }
  }
  pageInfo { ${pageInfoFields} hasNextPage }
`;

const busServiceFields = `service {
  date dayType status season kind sourceUrl
  tables { title from until url extra boarding pattern routeIds }
}`;
const busInfoFields = `serviceInfo { title sourceUrl extra added boarding via }`;

const busTripSlotFields = /* GraphQL */ `
  position
  ${busInfoFields}
  stopTimes { stopOrder time estimated }
`;

const youngOrganizerFields = /* GraphQL */ `
  id
  sourceId
  name
  normalizedName
  totalCount
  activeCount
  upcomingCount
  historyCount
`;

export const catalogGraphqlOperationDefinitions = [
  fieldQuery("catalog", {
    id: "catalog.semester.list.v1",
    title: "List semesters",
    description: "Lists the public semester catalog with bounded pagination.",
    operationName: "CatalogSemesters",
    field: "semesters",
    variables: { page: "PageInput" },
    selection: pageSelection(semesterFields),
  }),
  fieldQuery("catalog", {
    id: "catalog.semester.current.get.v1",
    title: "Get current semester",
    description: "Returns the current public semester, when configured.",
    operationName: "CatalogCurrentSemester",
    field: "currentSemester",
    selection: semesterFields,
  }),
  fieldQuery("catalog", {
    id: "catalog.course.search.v1",
    title: "Search courses",
    description:
      "Searches the public course catalog with filters and bounded pagination.",
    operationName: "CatalogCourses",
    field: "courses",
    variables: { page: "PageInput", filter: "CourseFilter" },
    selection: pageSelection(courseFields),
  }),
  fieldQuery("catalog", {
    id: "catalog.course.get.v1",
    title: "Get course",
    description: "Returns one public course by its teaching-system ID.",
    operationName: "CatalogCourse",
    field: "course",
    variables: { jwId: "Int!" },
    selection: courseFields,
  }),
  fieldQuery("catalog", {
    id: "catalog.course.section.list.v1",
    title: "List course section history",
    description:
      "Active and retired offerings for a course by jwId, newest semester first. Returns null for a missing course.",
    operationName: "CatalogCourseSections",
    field: "courseSections",
    variables: { jwId: "Int!", page: "PageInput" },
    selection: historyFields,
  }),
  fieldQuery("catalog", {
    id: "catalog.teacher.section.list.v1",
    title: "List teacher section history",
    description:
      "Active and retired offerings for a teacher by id, newest semester first. Returns null for a missing teacher.",
    operationName: "CatalogTeacherSections",
    field: "teacherSections",
    variables: { id: "Int!", page: "PageInput" },
    selection: historyFields,
  }),
  fieldQuery("catalog", {
    id: "catalog.section.search.v1",
    title: "Search sections",
    description:
      "Searches public course sections with filters and bounded pagination.",
    operationName: "CatalogSections",
    field: "sections",
    variables: { page: "PageInput", filter: "SectionFilter" },
    selection: pageSelection(sectionFields),
  }),
  fieldQuery("catalog", {
    id: "catalog.section.get.v1",
    title: "Get section",
    description: "Returns one public section by its teaching-system ID.",
    operationName: "CatalogSection",
    field: "section",
    variables: { jwId: "Int!" },
    selection: sectionFields,
  }),
  fieldQuery("catalog", {
    id: "catalog.teacher.search.v1",
    title: "Search teachers",
    description:
      "Searches the public teacher catalog with filters and bounded pagination.",
    operationName: "CatalogTeachers",
    field: "teachers",
    variables: { page: "PageInput", filter: "TeacherFilter" },
    selection: pageSelection(teacherFields),
  }),
  fieldQuery("catalog", {
    id: "catalog.teacher.get.v1",
    title: "Get teacher",
    description: "Returns one public teacher by internal numeric ID.",
    operationName: "CatalogTeacher",
    field: "teacher",
    variables: { id: "Int!" },
    selection: teacherFields,
  }),
  fieldQuery("catalog", {
    id: "catalog.bus.route.list.v1",
    title: "List bus routes",
    description: "Lists public campus bus routes with bounded pagination.",
    operationName: "BusRoutes",
    field: "busRoutes",
    variables: { page: "PageInput", serviceDate: "String" },
    selection: /* GraphQL */ `
      ${busServiceFields}
      items {
        ${busRouteFields}
      }
      campuses {
        id
        nameCn
        nameEn
        namePrimary
        nameSecondary
        latitude
        longitude
      }
      pageInfo {
        ${pageInfoFields}
      }
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.bus.timetable.get.v1",
    title: "Get bus timetable",
    description:
      "Supply serviceDate (YYYY-MM-DD in Shanghai) for published service. Omit for recurring patterns.",
    operationName: "BusTimetable",
    field: "busTimetable",
    variables: {
      routeId: "Int!",
      page: "PageInput",
      now: "DateTime",
      serviceDate: "String",
      versionKey: "String",
    },
    selection: /* GraphQL */ `
      ${busServiceFields}
      route {
        ${busRouteFields}
      }
      weekday { ${busTripSlotFields} }
      saturday { ${busTripSlotFields} }
      sunday { ${busTripSlotFields} }
      weekdayPageInfo {
        ${pageInfoFields}
      }
      saturdayPageInfo {
        ${pageInfoFields}
      }
      sundayPageInfo {
        ${pageInfoFields}
      }
      alternateRoutes {
        ${busRouteFields}
      }
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.bus.departure.next.v1",
    title: "Get next bus departure",
    description:
      "Returns the next dated shuttle for two campuses, across service days.",
    operationName: "BusNextDeparture",
    field: "busNextDeparture",
    variables: {
      originCampusId: "Int!",
      destinationCampusId: "Int!",
      atTime: "DateTime",
      versionKey: "String",
    },
    selection: /* GraphQL */ `
      tripId
      routeId
      routeDescription
      ${busInfoFields}
      serviceDate
      timeZone
      departureAtMs
      arrivalAtMs
      departureEstimated
      arrivalEstimated
      minutesUntilDeparture
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.weather.get.v1",
    title: "Get weather",
    description:
      "Returns the merged weather snapshot for one USTC campus location.",
    operationName: "CatalogWeather",
    field: "weather",
    variables: { locationKey: "String!" },
    selection: /* GraphQL */ `
      location {
        key
        name
        adcode
      }
      fetchedAt
      providers
      current {
        temperature
        feelsLike
        humidity
        windDirection
        windSpeed
        pressure
        visibility
        condition {
          text
          icon
        }
      }
      hourly {
        at
        temperature
        precipitationProbability
        precipitationAmount
        condition {
          text
          icon
        }
      }
      daily {
        date
        temperatureHigh
        temperatureLow
        condition {
          text
          icon
        }
      }
      alerts {
        title
        level
        content
        issuedAt
      }
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.young_event.list.v1",
    title: "List Young events",
    description:
      "Lists second-classroom signup events from young.ustc.edu.cn with filters and bounded pagination.",
    operationName: "CatalogYoungEvents",
    field: "youngEvents",
    variables: { page: "PageInput", filter: "YoungEventFilter" },
    selection: /* GraphQL */ `
      items { ${youngEventListFields} }
      unknownDateCount
      source { status lastSyncedAt }
      pageInfo { ${pageInfoFields} }
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.young_event.get.v1",
    title: "Get Young event",
    description:
      "Returns one second-classroom signup event by its young.ustc.edu.cn identifier.",
    operationName: "CatalogYoungEvent",
    field: "youngEvent",
    variables: { youngId: "String!" },
    selection: /* GraphQL */ `
      ${youngEventDetailFields}
      rawJson
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.young_event.get.v2",
    title: "Get structured Young event detail",
    description:
      "Returns structured activity and registration details, venues, organizations, and sanitized rich text.",
    operationName: "CatalogYoungEventV2",
    field: "youngEvent",
    variables: { youngId: "String!" },
    selection: /* GraphQL */ `
      ${youngEventDetailFields}
      activityStatusCode
      signupStatusCode
      requiresSignup
      categoryCode
      moduleCode
      formCode
      activityLevelCode
      departmentId
      upstreamOrganizerIds
      upstreamSponsorIds
      tagIds
      signupScopeCode
      signupDepartmentIds
      requiresSignupInfo
      allowedAttachmentTypes
      isOnline
      onlineMeetingInfo
      externalSponsor
    `,
  }),
  fieldQuery("catalog", {
    id: "catalog.young_organizer.list.v1",
    title: "List Young organizers",
    description:
      "Lists Young organizers with counts. Use scope=school for organizations across all roles.",
    operationName: "CatalogYoungOrganizers",
    field: "youngOrganizers",
    variables: {
      page: "PageInput",
      search: "String",
      scope: "YoungOrganizerScope",
    },
    selection: pageSelection(youngOrganizerFields),
  }),
  fieldQuery("catalog", {
    id: "catalog.young_organizer.get.v1",
    title: "Get Young organizer",
    description:
      "Returns one school or legacy Young organizer with counts. Filter activities by the returned ID.",
    operationName: "CatalogYoungOrganizer",
    field: "youngOrganizer",
    variables: { organizerId: "String!" },
    selection: youngOrganizerFields,
  }),
] as const satisfies readonly PersistedGraphqlOperationDefinition[];
