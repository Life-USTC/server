import { GraphQLError } from "graphql";
import { projectAuthenticatedUserProfile } from "@/features/profile/lib/account-profile-projection";
import { findAuthenticatedUserProfileById } from "@/features/profile/server/profile-read-model";
import {
  getSavedItemState,
  listSavedItems,
  readableSavedTypes,
  savedItemRequirement,
} from "@/features/saved-items/server/saved-items";
import {
  savedItemQuery,
  savedTarget,
} from "@/features/saved-items/server/schema";
import {
  InvalidAccountActivityCursorError,
  listOAuthClientActivityPage,
} from "@/features/settings/server/account-activity";
import {
  listSubscribedExamPage,
  listSubscribedHomeworkPage,
  listSubscribedSchedulePage,
} from "@/features/subscriptions/server/subscription-read-model";
import { listSubscribedMembershipPage } from "@/features/subscriptions/server/subscription-section-page";
import {
  listTodoPage,
  type TodoListFilters,
} from "@/features/todos/server/todo-service";
import { getCompactOverview } from "@/features/workspace/server/compact-overview-read-model";
import { listNoticeKeywords } from "@/features/workspace/server/notice-keywords";
import {
  listNotificationPreferences,
  listWorkspaceReminders,
} from "@/features/workspace/server/reminder-settings";
import { getWeatherReminders } from "@/features/workspace/server/weather-reminders";
import {
  listWorkspaceNotifications,
  personalInboxAccess,
} from "@/features/workspace/server/workspace-notification-service";
import { OAUTH_EMAIL_SCOPE } from "@/lib/oauth/constants";
import {
  GraphqlAuthError,
  type GraphqlScopeRequirement,
  requireGraphqlScope,
} from "./auth";
import type { GraphqlContext } from "./context";
import {
  validateGraphqlWeekday,
  validateOptionalGraphqlId,
} from "./input-boundaries";
import {
  type GraphqlPageInput,
  graphqlPageResolvers,
  normalizeGraphqlPage,
  paginateGraphqlArray,
} from "./pagination";
import {
  normalizeGraphqlShanghaiCalendarDate,
  parseGraphqlDateTimeInstant,
  validateGraphqlDateRange,
} from "./viewer-input";

type AuthenticatedScopeParent = { userId: string };

type TodoFilterInput = {
  completed?: boolean | null;
  dueAfter?: string | null;
  dueBefore?: string | null;
  priority?: TodoListFilters["priority"] | null;
};

type HomeworkFilterInput = {
  completed?: boolean | null;
  dueAtFrom?: string | null;
  dueAtTo?: string | null;
  semesterId?: number | null;
};

type ScheduleFilterInput = {
  dateFrom?: string | null;
  dateTo?: string | null;
  semesterId?: number | null;
  weekday?: number | null;
};

type ExamFilterInput = {
  dateFrom?: string | null;
  dateTo?: string | null;
  includeDateUnknown?: boolean | null;
  semesterId?: number | null;
};

type HomeworkParent = {
  completion?: { completedAt: Date } | null;
  completionRequired: boolean;
};

type ScheduleParent = {
  teacherParticipations: readonly { teacher: unknown }[];
};

type ExamParent = {
  id: number;
  jwId: number;
  examRooms: readonly unknown[];
};

type OverviewParent = Awaited<ReturnType<typeof getCompactOverview>>;

const READ_SCOPES = {
  profile: { feature: "account.profile", action: "read" },
  clientActivity: { feature: "account.client-activity", action: "read" },
  overview: { feature: "workspace.overview", action: "read" },
  notifications: { feature: "workspace.notification", action: "read" },
  todos: { feature: "workspace.todo", action: "read" },
  subscribedSections: { feature: "workspace.subscription", action: "read" },
  homeworks: { feature: "workspace.homework", action: "read" },
  schedules: { feature: "workspace.schedule", action: "read" },
  exams: { feature: "workspace.exam", action: "read" },
} as const satisfies Record<string, GraphqlScopeRequirement>;

function requireViewerUserId(
  context: GraphqlContext,
  requirement: GraphqlScopeRequirement,
) {
  return requireGraphqlScope(context.principal, requirement).userId;
}

function optionalInstant(value: string | null | undefined, field: string) {
  return value == null ? undefined : parseGraphqlDateTimeInstant(value, field);
}

function optionalShanghaiDate(value: string | null | undefined, field: string) {
  return value == null
    ? undefined
    : normalizeGraphqlShanghaiCalendarDate(value, field);
}

function instantRange(
  from: string | null | undefined,
  to: string | null | undefined,
  fromField: string,
  toField: string,
) {
  const dateFrom = optionalInstant(from, fromField);
  const dateTo = optionalInstant(to, toField);
  validateGraphqlDateRange(dateFrom, dateTo);
  return { dateFrom, dateTo };
}

function shanghaiDateRange(
  from: string | null | undefined,
  to: string | null | undefined,
  fromField: string,
  toField: string,
) {
  const dateFrom = optionalShanghaiDate(from, fromField);
  const dateTo = optionalShanghaiDate(to, toField);
  validateGraphqlDateRange(dateFrom, dateTo);
  return { dateFrom, dateTo };
}

export const graphqlScopeTypeDefs = /* GraphQL */ `
  enum TodoPriority {
    LOW
    MEDIUM
    HIGH
  }

  input TodoFilter {
    completed: Boolean
    priority: TodoPriority
    dueAfter: DateTime
    dueBefore: DateTime
  }

  input HomeworkFilter {
    completed: Boolean
    dueAtFrom: DateTime
    dueAtTo: DateTime
    semesterId: Int
  }

  input ScheduleFilter {
    dateFrom: DateTime
    dateTo: DateTime
    weekday: Int
    semesterId: Int
  }

  input ExamFilter {
    dateFrom: DateTime
    dateTo: DateTime
    includeDateUnknown: Boolean = true
    semesterId: Int
  }

  type UserProfile {
    id: ID!
    email: String
    username: String
    name: String!
    image: String
    isAdmin: Boolean
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type WorkspaceOverview {
    atTime: DateTime!
    today: Date!
    homeworkWindowEnd: DateTime!
    incompleteTodos: Int!
    completedTodos: Int!
    overdueTodos: Int!
    pendingHomeworks: Int!
    dueSoonHomeworks: Int!
    todaySchedules: Int!
    upcomingExams: Int!
  }

  type Todo {
    id: ID!
    title: String!
    content: String
    priority: TodoPriority!
    completed: Boolean!
    dueAt: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type TodoPage {
    items: [Todo!]!
    pageInfo: PageInfo!
  }

  type Homework {
    id: ID!
    title: String!
    isMajor: Boolean!
    requiresTeam: Boolean!
    completionRequired: Boolean!
    publishedAt: DateTime
    submissionStartAt: DateTime
    submissionDueAt: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!
    completed: Boolean!
    completedAt: DateTime
    commentCount: Int!
    section: Section!
  }

  type HomeworkPage {
    items: [Homework!]!
    pageInfo: PageInfo!
  }

  type ScheduleRoom {
    id: Int!
    jwId: Int!
    code: String!
    nameCn: String!
    nameEn: String
  }

  type ScheduleGroup {
    id: Int!
    jwId: Int!
    no: Int!
    isDefault: Boolean!
  }

  type ScheduleTeacherParticipation {
    teacher: Teacher!
    periods: Float
    exerciseClass: Boolean
  }

  type ScheduleTeacherParticipationPage {
    items: [ScheduleTeacherParticipation!]!
    pageInfo: PageInfo!
  }

  type Schedule {
    id: Int!
    periods: Float!
    date: Date
    weekday: Int!
    startTime: Int!
    endTime: Int!
    experiment: String
    customPlace: String
    lessonType: String
    weekIndex: Int!
    startUnit: Int!
    endUnit: Int!
    room: ScheduleRoom
    teachers(page: PageInput): TeacherPage!
    teacherParticipations(page: PageInput): ScheduleTeacherParticipationPage!
    scheduleGroup: ScheduleGroup!
    section: Section!
  }

  type SchedulePage {
    items: [Schedule!]!
    pageInfo: PageInfo!
  }

  type ExamBatch {
    id: Int!
    nameCn: String!
    nameEn: String
  }

  type ExamRoom {
    id: Int!
    room: String!
    count: Int!
  }

  type ExamRoomPage {
    items: [ExamRoom!]!
    pageInfo: PageInfo!
  }

  type ExamMonitor {
    jwId: Int!
    nameCn: String
    nameEn: String
  }

  type Exam {
    id: Int!
    """Original school identifier as a decimal string, including large identifiers."""
    sourceJwId: ID!
    """Legacy 32-bit key. For larger school identifiers this is the negative local exam ID."""
    jwId: Int!
    examType: Int
    startTime: Int
    endTime: Int
    examDate: Date
    examTakeCount: Int
    examMode: String
    grades: String
    adminClassNames: String
    monitors: [ExamMonitor!]
    examBatch: ExamBatch
    examRooms(page: PageInput): ExamRoomPage!
    section: Section!
  }

  type ExamPage {
    items: [Exam!]!
    pageInfo: PageInfo!
  }

  type Account {
    profile: UserProfile!
    clientActivity(cursor: String, limit: Int = 30): AccountClientActivityPage!
  }

  type AccountClientActivity {
    id: ID!
    action: String!
    outcome: String!
    channel: String!
    createdAt: DateTime!
    targetType: String
  }

  type AccountClientActivityPage {
    items: [AccountClientActivity!]!
    nextCursor: String
  }

  type SubscribedSection {
    kind: SubscriptionKind!
    section: Section!
  }

  type SubscribedSectionPage {
    items: [SubscribedSection!]!
    pageInfo: PageInfo!
  }

  type SavedItemState {
    type: String!
    id: ID!
    saved: Boolean!
  }

  type SavedItem {
    type: String!
    id: ID!
    title: String!
    subtitle: String
    path: String!
    savedAt: DateTime!
  }

  type SavedItemPage {
    items: [SavedItem!]!
    pageInfo: PageInfo!
  }

  type NoticeKeywordState {
    keyword: String!
    subscribed: Boolean!
  }

  type WorkspaceReminder {
    id: Int!
    version: Int!
    text: String!
    frequency: String!
    weekday: Int
    timeOfDay: String!
    cronExpression: String
    timezone: String!
    endDate: String
    paused: Boolean!
    nextAt: DateTime
  }
  type WorkspaceReminderPage {
    items: [WorkspaceReminder!]!
    pageInfo: PageInfo!
  }
  type WorkspaceWeatherReminders {
    version: Int!
    dailyEnabled: Boolean!
    dailyTime: String!
    dailyCampus: String!
    dailyQQ: Boolean!
    rainEnabled: Boolean!
    rainCampus: String!
    rainQQ: Boolean!
  }
  type WorkspaceNotificationPreference {
    channel: String!
    categories: [String!]!
    version: Int!
    changesSince: DateTime
  }
  type WorkspaceNotification {
    id: ID!
    kind: String!
    title: String!
    body: String!
    bodyEn: String
    href: String
    sourceId: ID
    youngId: String
    organizerId: ID
    startsAt: DateTime
    endsAt: DateTime
    location: String
    roomCode: String
    coveredAt: DateTime
    createdAt: DateTime!
    readAt: DateTime
    expiresAt: DateTime
  }

  type WorkspaceNotificationPage {
    items: [WorkspaceNotification!]!
    pageInfo: PageInfo!
  }

  type Workspace {
    """Bookmarks only. Types: section, course, teacher, event, publication, room."""
    savedItems(type: String, search: String, page: PageInput): SavedItemPage!
    savedItem(type: String!, id: ID!): SavedItemState!
    noticeKeywords: [String!]!
    reminders(page: PageInput): WorkspaceReminderPage!
    weatherReminders: WorkspaceWeatherReminders!
    notificationPreferences: [WorkspaceNotificationPreference!]!
    notifications(unread: Boolean = false, delivery: Boolean = false, page: PageInput): WorkspaceNotificationPage!
    overview(atTime: DateTime): WorkspaceOverview!
    todos(filter: TodoFilter, page: PageInput): TodoPage!
    subscribedSections(page: PageInput): SubscribedSectionPage!
    homeworks(filter: HomeworkFilter, page: PageInput): HomeworkPage!
    schedules(filter: ScheduleFilter, page: PageInput): SchedulePage!
    exams(filter: ExamFilter, page: PageInput): ExamPage!
  }
`;

export function graphqlAuthenticatedScopeResolver(
  _parent: unknown,
  _args: unknown,
  context: GraphqlContext,
) {
  return context.principal.kind === "anonymous"
    ? null
    : { userId: context.principal.userId };
}

export const graphqlScopeResolvers = {
  TodoPriority: {
    LOW: "low",
    MEDIUM: "medium",
    HIGH: "high",
  },
  SavedItemPage: graphqlPageResolvers,
  WorkspaceReminderPage: graphqlPageResolvers,
  WorkspaceNotificationPage: graphqlPageResolvers,
  TodoPage: graphqlPageResolvers,
  HomeworkPage: graphqlPageResolvers,
  SchedulePage: graphqlPageResolvers,
  ScheduleTeacherParticipationPage: graphqlPageResolvers,
  ExamPage: graphqlPageResolvers,
  ExamRoomPage: graphqlPageResolvers,
  Homework: {
    completionRequired: (homework: HomeworkParent) =>
      homework.completionRequired !== false,
    completed: (homework: HomeworkParent) => Boolean(homework.completion),
    completedAt: (homework: HomeworkParent) =>
      homework.completion?.completedAt ?? null,
  },
  Schedule: {
    teacherParticipations(
      schedule: ScheduleParent,
      args: { page?: GraphqlPageInput | null },
    ) {
      return paginateGraphqlArray(schedule.teacherParticipations, args.page);
    },
    teachers(
      schedule: ScheduleParent,
      args: { page?: GraphqlPageInput | null },
    ) {
      return paginateGraphqlArray(
        schedule.teacherParticipations.map(({ teacher }) => teacher),
        args.page,
      );
    },
  },
  Exam: {
    sourceJwId: (exam: ExamParent) => String(exam.jwId),
    jwId: (exam: ExamParent) =>
      exam.jwId <= 2147483647 ? exam.jwId : -exam.id,
    examRooms(exam: ExamParent, args: { page?: GraphqlPageInput | null }) {
      return paginateGraphqlArray(exam.examRooms, args.page);
    },
  },
  WorkspaceOverview: {
    atTime: (overview: OverviewParent) => overview.anchor.atTime,
    today: (overview: OverviewParent) => overview.anchor.todayStart,
    homeworkWindowEnd: (overview: OverviewParent) =>
      overview.anchor.homeworkWindowEnd,
    incompleteTodos: (overview: OverviewParent) =>
      overview.counts.todos.incomplete,
    completedTodos: (overview: OverviewParent) =>
      overview.counts.todos.completed,
    overdueTodos: (overview: OverviewParent) => overview.counts.todos.overdue,
    pendingHomeworks: (overview: OverviewParent) =>
      overview.counts.pendingHomeworks,
    dueSoonHomeworks: (overview: OverviewParent) =>
      overview.counts.dueSoonHomeworks,
    todaySchedules: (overview: OverviewParent) =>
      overview.counts.todaySchedules,
    upcomingExams: (overview: OverviewParent) => overview.counts.upcomingExams,
  },
  Account: {
    async profile(
      _account: AuthenticatedScopeParent,
      _args: unknown,
      context: GraphqlContext,
    ) {
      const principal = requireGraphqlScope(
        context.principal,
        READ_SCOPES.profile,
      );
      const userId = principal.userId;
      const profile = await findAuthenticatedUserProfileById(userId);
      if (!profile) {
        throw new GraphqlAuthError(
          "Authenticated user not found",
          "UNAUTHENTICATED",
          401,
        );
      }
      return projectAuthenticatedUserProfile(profile, {
        email:
          principal.kind === "session" ||
          principal.scopes.has(OAUTH_EMAIL_SCOPE),
        adminStatus: principal.kind === "session",
      });
    },
    async clientActivity(
      _account: AuthenticatedScopeParent,
      args: { cursor?: string | null; limit?: number | null },
      context: GraphqlContext,
    ) {
      const principal = requireGraphqlScope(
        context.principal,
        READ_SCOPES.clientActivity,
      );
      if (principal.kind !== "oauth") {
        throw new GraphqlAuthError(
          "OAuth client context is required",
          "FORBIDDEN",
          403,
          ["account.client-activity:read"],
        );
      }
      if (!principal.grantId) {
        throw new GraphqlAuthError(
          "OAuth grant context is required",
          "UNAUTHENTICATED",
          401,
        );
      }
      const limit = args.limit ?? 30;
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        throw new GraphQLError("limit must be between 1 and 50", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }
      try {
        return await listOAuthClientActivityPage(
          {
            userId: principal.userId,
            clientId: principal.clientId,
            grantId: principal.grantId,
          },
          { cursor: args.cursor, limit },
        );
      } catch (error) {
        if (error instanceof InvalidAccountActivityCursorError) {
          throw new GraphQLError("Invalid account activity cursor", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }
        throw error;
      }
    },
  },
  Workspace: {
    overview(
      _workspace: AuthenticatedScopeParent,
      args: { atTime?: string | null },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, READ_SCOPES.overview);
      return getCompactOverview(userId, {
        atTime: optionalInstant(args.atTime, "atTime"),
        includeSamples: false,
        locale: context.locale,
      });
    },
    reminders(
      _workspace: AuthenticatedScopeParent,
      args: { page?: GraphqlPageInput | null },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, {
        feature: "workspace.reminder",
        action: "read",
      });
      return listWorkspaceReminders(userId, normalizeGraphqlPage(args.page));
    },
    savedItems(
      _workspace: AuthenticatedScopeParent,
      args: {
        type?: string | null;
        search?: string | null;
        page?: GraphqlPageInput | null;
      },
      context: GraphqlContext,
    ) {
      const principal = requireGraphqlScope(context.principal, {
        feature: "workspace.saved-item",
        action: "read",
      });
      const parsed = savedItemQuery.safeParse({
        type: args.type ?? undefined,
        search: args.search ?? undefined,
        ...normalizeGraphqlPage(args.page),
      });
      if (!parsed.success)
        throw new GraphQLError("Invalid saved item filters", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      if (parsed.data.type)
        requireGraphqlScope(
          principal,
          savedItemRequirement(parsed.data.type, "read"),
        );
      return listSavedItems(
        principal.userId,
        parsed.data,
        context.locale,
        readableSavedTypes(principal),
      );
    },
    savedItem(
      _workspace: AuthenticatedScopeParent,
      args: { type: string; id: string },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, {
        feature: "workspace.saved-item",
        action: "read",
      });
      const parsed = savedTarget.safeParse(args);
      if (!parsed.success)
        throw new GraphQLError("Invalid saved item target", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      requireGraphqlScope(
        context.principal,
        savedItemRequirement(parsed.data.type, "read"),
      );
      return getSavedItemState(userId, parsed.data);
    },
    async noticeKeywords(
      _workspace: AuthenticatedScopeParent,
      _args: unknown,
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, {
        feature: "workspace.notice-keyword",
        action: "read",
      });
      return (await listNoticeKeywords(userId)).keywords;
    },
    weatherReminders(
      _workspace: AuthenticatedScopeParent,
      _args: unknown,
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, {
        feature: "workspace.notification-preference",
        action: "read",
      });
      return getWeatherReminders(userId);
    },
    async notificationPreferences(
      _workspace: AuthenticatedScopeParent,
      _args: unknown,
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, {
        feature: "workspace.notification-preference",
        action: "read",
      });
      return (await listNotificationPreferences(userId)).channels;
    },
    notifications(
      _workspace: AuthenticatedScopeParent,
      args: {
        page?: GraphqlPageInput | null;
        unread?: boolean | null;
        delivery?: boolean | null;
      },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, READ_SCOPES.notifications);
      return listWorkspaceNotifications(userId, {
        ...normalizeGraphqlPage(args.page),
        unread: args.unread ?? false,
        delivery: args.delivery ?? false,
        ...personalInboxAccess(context.principal),
      });
    },
    todos(
      _workspace: AuthenticatedScopeParent,
      args: {
        filter?: TodoFilterInput | null;
        page?: GraphqlPageInput | null;
      },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, READ_SCOPES.todos);
      const { dateFrom: dueAfter, dateTo: dueBefore } = instantRange(
        args.filter?.dueAfter,
        args.filter?.dueBefore,
        "dueAfter",
        "dueBefore",
      );
      const filters: TodoListFilters = {
        ...(args.filter?.completed != null
          ? { completed: args.filter.completed }
          : {}),
        ...(args.filter?.priority != null
          ? { priority: args.filter.priority }
          : {}),
        ...(dueAfter ? { dueAfter } : {}),
        ...(dueBefore ? { dueBefore } : {}),
      };
      return listTodoPage({
        filters,
        pagination: normalizeGraphqlPage(args.page),
        userId,
      });
    },
    subscribedSections(
      _workspace: AuthenticatedScopeParent,
      args: { page?: GraphqlPageInput | null },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(
        context,
        READ_SCOPES.subscribedSections,
      );
      return listSubscribedMembershipPage(userId, {
        locale: context.locale,
        pagination: normalizeGraphqlPage(args.page),
      });
    },
    homeworks(
      _workspace: AuthenticatedScopeParent,
      args: {
        filter?: HomeworkFilterInput | null;
        page?: GraphqlPageInput | null;
      },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, READ_SCOPES.homeworks);
      const { dateFrom: dueAtFrom, dateTo: dueAtTo } = instantRange(
        args.filter?.dueAtFrom,
        args.filter?.dueAtTo,
        "dueAtFrom",
        "dueAtTo",
      );
      return listSubscribedHomeworkPage(userId, {
        ...(args.filter?.completed != null
          ? { completed: args.filter.completed }
          : {}),
        dueAtFrom,
        dueAtTo,
        locale: context.locale,
        pagination: normalizeGraphqlPage(args.page),
        semesterId: validateOptionalGraphqlId(
          args.filter?.semesterId,
          "semesterId",
        ),
      });
    },
    schedules(
      _workspace: AuthenticatedScopeParent,
      args: {
        filter?: ScheduleFilterInput | null;
        page?: GraphqlPageInput | null;
      },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, READ_SCOPES.schedules);
      const { dateFrom, dateTo } = shanghaiDateRange(
        args.filter?.dateFrom,
        args.filter?.dateTo,
        "dateFrom",
        "dateTo",
      );
      return listSubscribedSchedulePage(userId, {
        dateFrom,
        dateTo,
        locale: context.locale,
        pagination: normalizeGraphqlPage(args.page),
        semesterId: validateOptionalGraphqlId(
          args.filter?.semesterId,
          "semesterId",
        ),
        weekday: validateGraphqlWeekday(args.filter?.weekday),
      });
    },
    exams(
      _workspace: AuthenticatedScopeParent,
      args: {
        filter?: ExamFilterInput | null;
        page?: GraphqlPageInput | null;
      },
      context: GraphqlContext,
    ) {
      const userId = requireViewerUserId(context, READ_SCOPES.exams);
      const { dateFrom, dateTo } = shanghaiDateRange(
        args.filter?.dateFrom,
        args.filter?.dateTo,
        "dateFrom",
        "dateTo",
      );
      return listSubscribedExamPage(userId, {
        dateFrom,
        dateTo,
        includeDateUnknown: args.filter?.includeDateUnknown ?? true,
        locale: context.locale,
        pagination: normalizeGraphqlPage(args.page),
        semesterId: validateOptionalGraphqlId(
          args.filter?.semesterId,
          "semesterId",
        ),
      });
    },
  },
};
