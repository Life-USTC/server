import type { PersistedGraphqlOperationDefinition } from "../operation-types";
import {
  busRouteFields,
  courseFields,
  pageInfoFields,
  sectionFields,
  semesterFields,
  teacherFields,
  youngEventDetailFields,
} from "./fragments";
import { query } from "./helpers";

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

export const catalogGraphqlOperationDefinitions = [
  query({
    id: "catalog.semester.list.v1",
    title: "List semesters",
    description: "Lists the public semester catalog with bounded pagination.",
    document: /* GraphQL */ `
      query CatalogSemesters($page: PageInput) {
        catalog {
          semesters(page: $page) {
            items {
              ${semesterFields}
            }
            pageInfo {
              ${pageInfoFields}
            }
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.semester.current.get.v1",
    title: "Get current semester",
    description: "Returns the current public semester, when configured.",
    document: /* GraphQL */ `
      query CatalogCurrentSemester {
        catalog {
          currentSemester {
            ${semesterFields}
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.course.search.v1",
    title: "Search courses",
    description:
      "Searches the public course catalog with filters and bounded pagination.",
    document: /* GraphQL */ `
      query CatalogCourses($page: PageInput, $filter: CourseFilter) {
        catalog {
          courses(page: $page, filter: $filter) {
            items {
              ${courseFields}
            }
            pageInfo {
              ${pageInfoFields}
            }
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.course.get.v1",
    title: "Get course",
    description: "Returns one public course by its teaching-system ID.",
    document: /* GraphQL */ `
      query CatalogCourse($jwId: Int!) {
        catalog {
          course(jwId: $jwId) {
            ${courseFields}
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.course.section.list.v1",
    title: "List course section history",
    description:
      "Active and retired offerings for a course by jwId, newest semester first. Returns null for a missing course.",
    document: /* GraphQL */ `
      query CatalogCourseSections($jwId: Int!, $page: PageInput) {
        catalog {
          courseSections(jwId: $jwId, page: $page) { ${historyFields} }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.teacher.section.list.v1",
    title: "List teacher section history",
    description:
      "Active and retired offerings for a teacher by id, newest semester first. Returns null for a missing teacher.",
    document: /* GraphQL */ `
      query CatalogTeacherSections($id: Int!, $page: PageInput) {
        catalog {
          teacherSections(id: $id, page: $page) { ${historyFields} }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.section.search.v1",
    title: "Search sections",
    description:
      "Searches public course sections with filters and bounded pagination.",
    document: /* GraphQL */ `
      query CatalogSections($page: PageInput, $filter: SectionFilter) {
        catalog {
          sections(page: $page, filter: $filter) {
            items {
              ${sectionFields}
            }
            pageInfo {
              ${pageInfoFields}
            }
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.section.get.v1",
    title: "Get section",
    description: "Returns one public section by its teaching-system ID.",
    document: /* GraphQL */ `
      query CatalogSection($jwId: Int!) {
        catalog {
          section(jwId: $jwId) {
            ${sectionFields}
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.teacher.search.v1",
    title: "Search teachers",
    description:
      "Searches the public teacher catalog with filters and bounded pagination.",
    document: /* GraphQL */ `
      query CatalogTeachers($page: PageInput, $filter: TeacherFilter) {
        catalog {
          teachers(page: $page, filter: $filter) {
            items {
              ${teacherFields}
            }
            pageInfo {
              ${pageInfoFields}
            }
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.teacher.get.v1",
    title: "Get teacher",
    description: "Returns one public teacher by internal numeric ID.",
    document: /* GraphQL */ `
      query CatalogTeacher($id: Int!) {
        catalog {
          teacher(id: $id) {
            ${teacherFields}
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.bus.route.list.v1",
    title: "List bus routes",
    description: "Lists public campus bus routes with bounded pagination.",
    document: /* GraphQL */ `
      query BusRoutes($page: PageInput, $serviceDate: String) {
        catalog {
          busRoutes(page: $page, serviceDate: $serviceDate) {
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
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.bus.timetable.get.v1",
    title: "Get bus timetable",
    description:
      "Supply serviceDate (YYYY-MM-DD in Shanghai) for published service. Omit for recurring patterns.",
    document: /* GraphQL */ `
      query BusTimetable(
        $routeId: Int!
        $page: PageInput
        $now: DateTime
        $serviceDate: String
        $versionKey: String
      ) {
        catalog {
          busTimetable(
            routeId: $routeId
            page: $page
            now: $now
            serviceDate: $serviceDate
            versionKey: $versionKey
          ) {
            ${busServiceFields}
            route {
              ${busRouteFields}
            }
            weekday {
              position
              ${busInfoFields}
              stopTimes {
                stopOrder
                time
                estimated
              }
            }
            saturday {
              position
              ${busInfoFields}
              stopTimes {
                stopOrder
                time
                estimated
              }
            }
            sunday {
              position
              ${busInfoFields}
              stopTimes {
                stopOrder
                time
                estimated
              }
            }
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
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.bus.departure.next.v1",
    title: "Get next bus departure",
    description:
      "Returns the next dated shuttle for two campuses, across service days.",
    document: /* GraphQL */ `
      query BusNextDeparture(
        $originCampusId: Int!
        $destinationCampusId: Int!
        $atTime: DateTime
        $versionKey: String
      ) {
        catalog {
          busNextDeparture(
            originCampusId: $originCampusId
            destinationCampusId: $destinationCampusId
            atTime: $atTime
            versionKey: $versionKey
          ) {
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
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.weather.get.v1",
    title: "Get weather",
    description:
      "Returns the merged weather snapshot for one USTC campus location.",
    document: /* GraphQL */ `
      query CatalogWeather($locationKey: String!) {
        catalog {
          weather(locationKey: $locationKey) {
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
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.young_event.list.v1",
    title: "List Young events",
    description:
      "Lists second-classroom signup events from young.ustc.edu.cn with filters and bounded pagination.",
    document: /* GraphQL */ `
      query CatalogYoungEvents($page: PageInput, $filter: YoungEventFilter) {
        catalog {
          youngEvents(page: $page, filter: $filter) {
            items {
              youngId
              name
              category
              department
              organizer
              organizerId
              organizingUnit { sourceId name }
              status
              location
              imageUrl
              hours
              capacity
              appliedCount
              startAt
              endAt
              applyStartAt
              applyEndAt
              isActive
              sourceMissing
              lastSeenAt
              createdAt
              activityLevel
              module
              form
              grades
              sponsor
              contactName
              contactTel
              duration
              serviceHour
              sumHours
              sumPersons
              partakeNum
              favCount
              limitNum
              createdAtUpstream
              auditedAt
              updatedAtUpstream
              places {
                placeInfo
                placeSt
                placeEt
              }
            }
            unknownDateCount
            source {
              status
              lastSyncedAt
            }
            pageInfo {
              ${pageInfoFields}
            }
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.young_event.get.v1",
    title: "Get Young event",
    description:
      "Returns one second-classroom signup event by its young.ustc.edu.cn identifier.",
    document: /* GraphQL */ `
      query CatalogYoungEvent($youngId: String!) {
        catalog {
          youngEvent(youngId: $youngId) {
            ${youngEventDetailFields}
            rawJson
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.young_event.get.v2",
    title: "Get structured Young event detail",
    description:
      "Returns structured activity and registration details, venues, organizations, and sanitized rich text.",
    document: /* GraphQL */ `
      query CatalogYoungEventV2($youngId: String!) {
        catalog {
          youngEvent(youngId: $youngId) {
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
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.young_organizer.list.v1",
    title: "List Young organizers",
    description:
      "Lists Young organizers with counts. Use scope=school for organizations across all roles.",
    document: /* GraphQL */ `
      query CatalogYoungOrganizers($page: PageInput, $search: String, $scope: YoungOrganizerScope) {
        catalog {
          youngOrganizers(page: $page, search: $search, scope: $scope) {
            items {
              id
              sourceId
              name
              normalizedName
              totalCount
              activeCount
              upcomingCount
              historyCount
            }
            pageInfo {
              ${pageInfoFields}
            }
          }
        }
      }
    `,
    scopes: [],
  }),
  query({
    id: "catalog.young_organizer.get.v1",
    title: "Get Young organizer",
    description:
      "Returns one school or legacy Young organizer with counts. Filter activities by the returned ID.",
    document: /* GraphQL */ `
      query CatalogYoungOrganizer($organizerId: String!) {
        catalog {
          youngOrganizer(organizerId: $organizerId) {
            id
            sourceId
            name
            normalizedName
            totalCount
            activeCount
            upcomingCount
            historyCount
          }
        }
      }
    `,
    scopes: [],
  }),
] as const satisfies readonly PersistedGraphqlOperationDefinition[];
