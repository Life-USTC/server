import {
  GraphQLError,
  type GraphQLObjectType,
  type GraphQLResolveInfo,
  getNamedType,
} from "graphql";
import { collectSubfields } from "graphql/execution/collectFields";
import { createSchema } from "graphql-yoga";
import { selectNextBusDeparture } from "@/features/bus/lib/bus-next-departures";
import {
  getBusRouteTimetable,
  listBusRoutes,
} from "@/features/bus/server/bus-catalog";
import { getNextBusDepartures } from "@/features/bus/server/bus-query-service";
import { getCachedCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import { listCourseSummaries } from "@/features/catalog/server/course-summary-read-model";
import { listProtocolSemesters } from "@/features/catalog/server/public-semester-reader";
import { listSectionHistory } from "@/features/catalog/server/section-history-read-model";
import { listSections } from "@/features/catalog/server/section-summary-read-model";
import { listTeacherSummaries } from "@/features/catalog/server/teacher-summary-read-model";
import { filterCatalogLinks } from "@/features/catalog-links/lib/catalog-link-search";
import { getPublicCatalogLinksData } from "@/features/catalog-links/server/catalog-link-data";
import { getPublicUserIdentityByIdentifier } from "@/features/profile/server/user-profile-page-data";
import { getRoomMapForValidatedCode } from "@/features/rooms/server/room-map-service";
import { getWeatherSnapshot } from "@/features/weather/server/weather-service";
import {
  getYoungEvent,
  getYoungEventWithSource,
  getYoungOrganizer,
  listYoungEvents,
  listYoungOrganizers,
} from "@/features/young/server/young-event-service";
import schemaSdl from "../../../docs/graphql/schema.graphql?raw";
import {
  capGraphqlAlternateRoutes,
  capGraphqlBusCampuses,
  capGraphqlBusRoute,
  capGraphqlBusTripSlots,
} from "./bus-output";
import { graphqlCommunityResolvers } from "./community";
import type { GraphqlContext, GraphqlServerContext } from "./context";
import { graphqlDateScalar, graphqlDateTimeScalar } from "./date-scalar";
import {
  GRAPHQL_FEATURE_RESOLVER_MAPPINGS,
  observeGraphqlResolverMap,
} from "./feature-observability";
import {
  requireGraphqlId,
  requireGraphqlYoungEventId,
  requireGraphqlYoungOrganizerId,
  validateGraphqlAdvancedFilters,
  validateGraphqlIdList,
  validateGraphqlRoomCode,
  validateGraphqlSearch,
  validateGraphqlServiceDate,
  validateGraphqlTeacherCode,
  validateGraphqlVersionKey,
  validateGraphqlWeatherLocationKey,
  validateGraphqlYoungDate,
  validateGraphqlYoungText,
  validateOptionalGraphqlId,
} from "./input-boundaries";
import { graphqlMutationResolvers } from "./mutations";
import {
  type GraphqlPageInput,
  graphqlPageResolvers,
  needsExactPage,
  normalizeGraphqlPage,
  paginateGraphqlArray,
} from "./pagination";
import {
  graphqlAuthenticatedScopeResolver,
  graphqlScopeResolvers,
} from "./workspace";
import {
  youngWorkspaceMutationResolvers,
  youngWorkspacePageResolvers,
  youngWorkspaceResolvers,
} from "./young-workspace";

type TeacherParent = {
  id: number;
  _count?: { sections?: number };
};

export const graphqlSchema = createSchema<
  GraphqlServerContext & GraphqlContext
>({
  typeDefs: schemaSdl,
  resolverValidationOptions: { requireResolversToMatchSchema: "error" },
  resolvers: {
    PageInfo: {
      hasNextPage: (value: {
        hasNextPage?: boolean;
        page: number;
        totalPages: number;
      }) => value.hasNextPage ?? value.page < value.totalPages,
    },
    Date: graphqlDateScalar,
    DateTime: graphqlDateTimeScalar,
    SemesterPage: graphqlPageResolvers,
    CoursePage: graphqlPageResolvers,
    SectionPage: graphqlPageResolvers,
    SectionHistoryPage: graphqlPageResolvers,
    SectionHistoryTeacherPage: graphqlPageResolvers,
    SectionHistoryEntry: {
      teachers(
        entry: { teachers: readonly unknown[] },
        args: { page?: GraphqlPageInput | null },
      ) {
        return paginateGraphqlArray(entry.teachers, args.page);
      },
    },
    SubscribedSectionPage: graphqlPageResolvers,
    TeacherPage: graphqlPageResolvers,
    BusRoutePage: graphqlPageResolvers,
    YoungEventPage: graphqlPageResolvers,
    ...youngWorkspacePageResolvers,
    YoungOrganizerPage: graphqlPageResolvers,
    ...graphqlScopeResolvers,
    ...graphqlMutationResolvers,
    Workspace: observeGraphqlResolverMap(
      { ...graphqlScopeResolvers.Workspace, ...youngWorkspaceResolvers },
      GRAPHQL_FEATURE_RESOLVER_MAPPINGS.Workspace,
    ),
    Mutation: observeGraphqlResolverMap(
      {
        ...graphqlMutationResolvers.Mutation,
        ...youngWorkspaceMutationResolvers,
      },
      GRAPHQL_FEATURE_RESOLVER_MAPPINGS.Mutation,
    ),
    YoungEvent: {
      // rawJson is an arbitrary upstream object and the schema has no JSON
      // scalar, so hand it to clients as a JSON string.
      rawJson(event: { rawJson?: unknown }) {
        return event.rawJson == null ? null : JSON.stringify(event.rawJson);
      },
    },
    Teacher: {
      async sectionCount(teacher: TeacherParent, _args, context) {
        const count = teacher._count?.sections;
        if (typeof count === "number") return count;
        const detail = await context.loaders.teacherById.load(teacher.id);
        return detail?._count.sections ?? 0;
      },
    },
    Query: {
      catalog: () => ({}),
      workspace: graphqlAuthenticatedScopeResolver,
      community: () => ({}),
      account: graphqlAuthenticatedScopeResolver,
    },
    Account: observeGraphqlResolverMap(
      graphqlScopeResolvers.Account,
      GRAPHQL_FEATURE_RESOLVER_MAPPINGS.Account,
    ),
    Community: observeGraphqlResolverMap(
      {
        ...graphqlCommunityResolvers,
        async user(_parent, args: { identifier: string }) {
          return getPublicUserIdentityByIdentifier(args.identifier);
        },
      },
      GRAPHQL_FEATURE_RESOLVER_MAPPINGS.Community,
    ),
    Catalog: observeGraphqlResolverMap(
      {
        semesters(_parent, args: { page?: GraphqlPageInput | null }) {
          const pagination = normalizeGraphqlPage(args.page);
          return listProtocolSemesters(pagination);
        },
        currentSemester() {
          return getCachedCurrentSemester(new Date());
        },
        courses(
          _parent,
          args: {
            filter?: {
              search?: string | null;
              educationLevelId?: number | null;
              categoryId?: number | null;
              classTypeId?: number | null;
            } | null;
            page?: GraphqlPageInput | null;
          },
          context,
          info,
        ) {
          const filter = args.filter;
          const input = {
            filters: {
              ...validateGraphqlAdvancedFilters("courses", filter),
              search: validateGraphqlSearch(filter?.search),
              educationLevelId: validateOptionalGraphqlId(
                filter?.educationLevelId,
                "educationLevelId",
              ),
              categoryId: validateOptionalGraphqlId(
                filter?.categoryId,
                "categoryId",
              ),
              classTypeId: validateOptionalGraphqlId(
                filter?.classTypeId,
                "classTypeId",
              ),
            },
            locale: context.locale,
            pagination: normalizeGraphqlPage(args.page),
          };
          return needsExactPage(info, "CoursePage")
            ? listCourseSummaries(input)
            : listCourseSummaries(input, "window");
        },
        course(_parent, args: { jwId: number }, context) {
          return context.loaders.courseByJwId.load(
            requireGraphqlId(args.jwId, "jwId"),
          );
        },
        courseSections(
          _parent,
          args: { jwId: number; page?: GraphqlPageInput | null },
          context,
        ) {
          return listSectionHistory({
            scope: {
              kind: "course",
              jwId: requireGraphqlId(args.jwId, "jwId"),
            },
            locale: context.locale,
            pagination: normalizeGraphqlPage(args.page),
          });
        },
        teacherSections(
          _parent,
          args: { id: number; page?: GraphqlPageInput | null },
          context,
        ) {
          return listSectionHistory({
            scope: { kind: "teacher", id: requireGraphqlId(args.id, "id") },
            locale: context.locale,
            pagination: normalizeGraphqlPage(args.page),
          });
        },
        sections(
          _parent,
          args: {
            filter?: {
              courseId?: number | null;
              courseJwId?: number | null;
              semesterId?: number | null;
              semesterJwId?: number | null;
              campusId?: number | null;
              departmentId?: number | null;
              teacherId?: number | null;
              teacherCode?: string | null;
              ids?: number[] | null;
              jwIds?: number[] | null;
              search?: string | null;
            } | null;
            page?: GraphqlPageInput | null;
          },
          context,
        ) {
          const filter = args.filter;
          return listSections({
            filters: {
              ...validateGraphqlAdvancedFilters("sections", filter),
              courseId: validateOptionalGraphqlId(filter?.courseId, "courseId"),
              courseJwId: validateOptionalGraphqlId(
                filter?.courseJwId,
                "courseJwId",
              ),
              semesterId: validateOptionalGraphqlId(
                filter?.semesterId,
                "semesterId",
              ),
              semesterJwId: validateOptionalGraphqlId(
                filter?.semesterJwId,
                "semesterJwId",
              ),
              campusId: validateOptionalGraphqlId(filter?.campusId, "campusId"),
              departmentId: validateOptionalGraphqlId(
                filter?.departmentId,
                "departmentId",
              ),
              teacherId: validateOptionalGraphqlId(
                filter?.teacherId,
                "teacherId",
              ),
              teacherCode: validateGraphqlTeacherCode(filter?.teacherCode),
              ids: validateGraphqlIdList(filter?.ids, "ids"),
              jwIds: validateGraphqlIdList(filter?.jwIds, "jwIds"),
              search: validateGraphqlSearch(filter?.search),
            },
            locale: context.locale,
            pagination: normalizeGraphqlPage(args.page),
          });
        },
        section(_parent, args: { jwId: number }, context) {
          return context.loaders.sectionByJwId.load(
            requireGraphqlId(args.jwId, "jwId"),
          );
        },
        teachers(
          _parent,
          args: {
            filter?: {
              departmentId?: number | null;
              search?: string;
            } | null;
            page?: GraphqlPageInput | null;
          },
          context,
        ) {
          return listTeacherSummaries({
            filters: {
              ...validateGraphqlAdvancedFilters("teachers", args.filter),
              departmentId: validateOptionalGraphqlId(
                args.filter?.departmentId,
                "departmentId",
              ),
              search: validateGraphqlSearch(args.filter?.search),
            },
            locale: context.locale,
            pagination: normalizeGraphqlPage(args.page),
          });
        },
        teacher(_parent, args: { id: number }, context) {
          return context.loaders.teacherById.load(
            requireGraphqlId(args.id, "id"),
          );
        },
        async busRoutes(
          _parent,
          args: { page?: GraphqlPageInput | null; serviceDate?: string | null },
          context,
        ) {
          const result = await listBusRoutes(
            context.locale,
            validateGraphqlServiceDate(args.serviceDate),
          );
          const { data, pagination } = paginateGraphqlArray(
            result.routes,
            args.page,
          );
          return {
            service: result.service,
            data: data.map(capGraphqlBusRoute),
            pagination,
            campuses: capGraphqlBusCampuses(result.campuses),
          };
        },
        async busTimetable(
          _parent,
          args: {
            routeId: number;
            page?: GraphqlPageInput | null;
            now?: string | null;
            serviceDate?: string | null;
            versionKey?: string | null;
          },
          context,
        ) {
          const routeId = requireGraphqlId(args.routeId, "routeId");
          const result = await getBusRouteTimetable({
            routeId,
            locale: context.locale,
            now: args.now ?? undefined,
            serviceDate: validateGraphqlServiceDate(args.serviceDate),
            versionKey: validateGraphqlVersionKey(args.versionKey),
          });
          if (!result) return null;

          const weekdayPage = paginateGraphqlArray(result.weekday, args.page);
          const saturdayPage = paginateGraphqlArray(result.saturday, args.page);
          const sundayPage = paginateGraphqlArray(result.sunday, args.page);
          return {
            service: result.service,
            route: capGraphqlBusRoute(result.route),
            weekday: capGraphqlBusTripSlots(weekdayPage.data),
            saturday: capGraphqlBusTripSlots(saturdayPage.data),
            sunday: capGraphqlBusTripSlots(sundayPage.data),
            weekdayPageInfo: weekdayPage.pagination,
            saturdayPageInfo: saturdayPage.pagination,
            sundayPageInfo: sundayPage.pagination,
            alternateRoutes: capGraphqlAlternateRoutes(result.alternateRoutes),
          };
        },
        async busNextDeparture(
          _parent,
          args: {
            originCampusId: number;
            destinationCampusId: number;
            atTime?: string | null;
            versionKey?: string | null;
          },
          context,
        ) {
          const result = await getNextBusDepartures({
            originCampusId: requireGraphqlId(
              args.originCampusId,
              "originCampusId",
            ),
            destinationCampusId: requireGraphqlId(
              args.destinationCampusId,
              "destinationCampusId",
            ),
            locale: context.locale,
            atTime: args.atTime ?? undefined,
            versionKey: validateGraphqlVersionKey(args.versionKey),
            limit: 1,
          });
          if (!result) return null;

          const next = selectNextBusDeparture(result);
          return next
            ? {
                ...next,
                timeZone: result.timeZone,
                routeDescription: next.route.descriptionPrimary,
              }
            : null;
        },
        links(_parent, args: { query?: string | null }, context) {
          const links = getPublicCatalogLinksData(context.locale).catalogLinks;
          return filterCatalogLinks(links, args.query ?? "");
        },
        roomMap(_parent, args: { code: string }) {
          return getRoomMapForValidatedCode(validateGraphqlRoomCode(args.code));
        },
        weather(_parent, args: { locationKey: string }) {
          return getWeatherSnapshot(
            validateGraphqlWeatherLocationKey(args.locationKey),
          );
        },
        async youngEvents(
          _parent,
          args: {
            filter?: {
              active?: boolean | null;
              category?: string | null;
              module?: string | null;
              activityLevel?: string | null;
              search?: string | null;
              organizerId?: string | null;
              organizationId?: string | null;
              dateFrom?: string | null;
              dateTo?: string | null;
              dateUnknown?: boolean | null;
              timeBasis?: "activity" | "registration" | null;
            } | null;
            page?: GraphqlPageInput | null;
          },
          _context,
          info,
        ) {
          const pagination = normalizeGraphqlPage(args.page);
          const dateFrom = validateGraphqlYoungDate(
            args.filter?.dateFrom,
            "dateFrom",
          );
          const dateTo = validateGraphqlYoungDate(
            args.filter?.dateTo,
            "dateTo",
          );
          try {
            const input = {
              active: args.filter?.active ?? undefined,
              dateUnknown: args.filter?.dateUnknown ?? undefined,
              category: validateGraphqlYoungText(
                args.filter?.category,
                "category",
              ),
              module: validateGraphqlYoungText(args.filter?.module, "module"),
              activityLevel: validateGraphqlYoungText(
                args.filter?.activityLevel,
                "activityLevel",
              ),
              search: validateGraphqlYoungText(args.filter?.search, "search"),
              organizerId: args.filter?.organizerId
                ? requireGraphqlYoungOrganizerId(args.filter.organizerId)
                : undefined,
              organizationId: validateGraphqlYoungText(
                args.filter?.organizationId,
                "organizationId",
              ),
              dateFrom,
              dateTo,
              timeBasis: args.filter?.timeBasis ?? undefined,
              page: pagination.page,
              pageSize: pagination.pageSize,
            };
            return await (needsExactPage(info, "YoungEventPage")
              ? listYoungEvents(input)
              : listYoungEvents(input, "window"));
          } catch (error) {
            if (error instanceof RangeError) {
              throw new GraphQLError(error.message, {
                extensions: { code: "BAD_USER_INPUT" },
              });
            }
            throw error;
          }
        },
        youngEvent(
          _parent,
          args: { youngId: string },
          _context,
          info: GraphQLResolveInfo,
        ) {
          const youngId = requireGraphqlYoungEventId(args.youngId);
          const fields = collectSubfields(
            info.schema,
            info.fragments,
            info.variableValues,
            getNamedType(info.returnType) as GraphQLObjectType,
            info.fieldNodes,
          );
          return [...fields.values()].some(
            ([field]) => field.name.value === "rawJson",
          )
            ? getYoungEventWithSource(youngId, "graphql")
            : getYoungEvent(youngId, "page");
        },
        youngOrganizers(
          _parent,
          args: {
            page?: GraphqlPageInput | null;
            search?: string | null;
            scope?: "school" | null;
          },
        ) {
          const pagination = normalizeGraphqlPage(args.page);
          return listYoungOrganizers({
            search: validateGraphqlYoungText(args.search, "search"),
            scope: args.scope,
            page: pagination.page,
            pageSize: pagination.pageSize,
          });
        },
        async youngOrganizer(_parent, args: { organizerId: string }) {
          return getYoungOrganizer(
            requireGraphqlYoungOrganizerId(args.organizerId),
          );
        },
      },
      GRAPHQL_FEATURE_RESOLVER_MAPPINGS.Catalog,
    ),
  },
});
