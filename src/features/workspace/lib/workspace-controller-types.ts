import type { CatalogLinkDirectoryGroup } from "@/features/catalog-links/lib/catalog-link-directory";
import type { CatalogLinkSearchable } from "@/features/catalog-links/lib/catalog-link-search";
import type { CatalogLinkIcon } from "@/features/catalog-links/lib/catalog-links";
import type { HomeworkCapabilities } from "@/features/homeworks/lib/homework-capabilities";
import type { SubscriptionKind } from "@/features/subscriptions/lib/subscription-kind";
import type { TodoPriorityValue } from "@/features/todos/lib/todo-priority";
import type { WorkspaceNavTabId } from "@/features/workspace/lib/workspace-nav";
import type { WorkspaceTabLabels } from "@/features/workspace/server/workspace-page-copy";
import type { AppPageCopy, getHomeViewerCopy } from "@/lib/shell/page-copy";
import type { WorkspaceExamRow, WorkspaceExamSection } from "./exam-types";

type WorkspaceRecord = Record<string, unknown>;

export type WorkspaceTabCopy<Tab extends WorkspaceNavTabId> = Extract<
  WorkspaceTabLabels,
  { tab: Tab }
>["copy"];
export type WorkspaceCommonCopy = AppPageCopy["common"];
export type WorkspaceHomepageCopy = AppPageCopy["homepage"];
export type WorkspaceCopy = AppPageCopy["workspace"];
export type WorkspaceSectionCopy = AppPageCopy["sectionDetail"];
export type WorkspaceSubscriptionsCopy = AppPageCopy["subscriptions"];
export type WorkspaceHomeworksCopy = AppPageCopy["homeworks"];
export type WorkspaceMyHomeworksCopy = AppPageCopy["myHomeworks"];
export type WorkspaceTodosCopy = AppPageCopy["todos"];

export type WorkspaceHomeworkItem = WorkspaceRecord & {
  completion?: unknown | null;
  completionRequired?: boolean;
  completed?: boolean;
  dateKey?: string | null;
  description?: string | null;
  id: string;
  section?: {
    code?: string | null;
    course?: {
      nameCn?: string | null;
      namePrimary?: string | null;
    } | null;
    courseName?: string | null;
    jwId?: number | null;
    semesterName?: string | null;
  } | null;
  submissionDueAt: Date | string | null;
  title: string;
};

export type WorkspaceTodoItem = WorkspaceRecord & {
  completed: boolean;
  content?: string | null;
  dueAt?: Date | string | null;
  id: string;
  priority: TodoPriorityValue;
  title: string;
};

export type WorkspaceCalendarTodoItem = WorkspaceRecord & {
  completed?: boolean;
  content?: string | null;
  dateKey?: string | null;
  dueAt?: Date | string | null;
  id: string;
  priority: TodoPriorityValue;
  title: string;
};

export type WorkspaceSessionItem = WorkspaceRecord & {
  badge?: string;
  weekIndex?: number | null;
  courseName: string;
  dateKey?: string | null;
  endTime: number;
  id: number | string;
  location: string;
  sectionJwId: number | null;
  sectionCode: string | null;
  startTime: number;
  teacherDisplay?: string | null;
};

export type WorkspaceOverviewExamItem = WorkspaceRecord & {
  courseName: string;
  date?: Date | string | null;
  dateKey?: string | null;
  endTime?: number | null;
  examMode?: string | null;
  examType?: number | null;
  id: number | string;
  rooms?: Array<{ room: string; count: number }> | string | null;
  startTime?: number | null;
};

export type WorkspaceOverviewUpcomingExamItem = WorkspaceRecord & {
  courseName: string;
  date: string;
};

export type CatalogLinkItem = WorkspaceRecord &
  CatalogLinkSearchable & {
    clickCount: number;
    icon: CatalogLinkIcon;
    isPinned: boolean;
    slug: string;
    url: string;
  };

export type WorkspaceOverviewLinkItem = CatalogLinkItem;

export type WorkspaceLinkPinAction = "pin" | "unpin";
export type WorkspaceLinkPinSubmit = (
  slug: string,
  action: WorkspaceLinkPinAction,
) => void;

export type WorkspaceOverviewData = WorkspaceRecord & {
  currentTermName: string | null;
  calendar?: WorkspaceCalendarData | null;
  dueToday: WorkspaceHomeworkItem[];
  hasAnySelection?: boolean;
  hasCurrentTermSelection: boolean;
  overviewLinks: WorkspaceOverviewLinkItem[];
  pendingHomeworks: WorkspaceHomeworkItem[];
  todaySessions: WorkspaceSessionItem[];
};

export type WorkspaceCalendarPreviewData = WorkspaceRecord & {
  referenceDate?: string | null;
  allExams: WorkspaceOverviewExamItem[];
  allSessions: WorkspaceSessionItem[];
  calendarSemesterPicker: Array<{ id: number; name?: string | null }>;
  semesterHomeworks: WorkspaceHomeworkItem[];
  semesterTodos: WorkspaceCalendarTodoItem[];
  todayDate: string;
};

export type WorkspaceCalendarData = WorkspaceCalendarPreviewData & {
  activeCalendarSemesterId?: number | null;
  activeCalendarSemesterName?: string | null;
  calendarSemesterNavList?: Array<{ id: number; name?: string | null }>;
  semesterWeeks?: string[][];
};

export type WorkspaceHomeworksData = WorkspaceRecord & {
  homeworkSummaries: WorkspaceHomeworkItem[];
  sections: WorkspaceHomeworkSectionOption[];
};

export type WorkspaceHomeworkSectionOption = WorkspaceRecord & {
  code?: string | null;
  course?: {
    code?: string | null;
    name?: string | null;
  } | null;
  courseCode?: string | null;
  courseName?: string | null;
  id: number | string;
  nextClassStarts?: string[];
  jwId?: number | null;
  semesterStart?: string | null;
  semesterEnd?: string | null;
  semesterName?: string | null;
  teacherName?: string | null;
};

export type WorkspaceSubscribedSection = WorkspaceRecord &
  WorkspaceExamSection & {
    kind: SubscriptionKind;
    code: string;
    credits?: number | string | null;
    id: number;
    jwId: number;
    course: WorkspaceExamSection["course"] & {
      code?: string | null;
      jwId?: number | null;
    };
    semester?: {
      endDate?: string | null;
      id?: number | string | null;
      nameCn?: string | null;
      startDate?: string | null;
    } | null;
    teachers: Array<{ namePrimary?: string | null }>;
  };

export type WorkspaceSubscriptionsData = WorkspaceRecord & {
  semesters: Array<{ id: number; nameCn: string }>;
  currentSemesterId?: number | null;
  subscriptions: Array<
    WorkspaceRecord & {
      sections: WorkspaceSubscribedSection[];
    }
  >;
};

export type WorkspaceNavStats = WorkspaceRecord & {
  user: { id: string };
  calendarItemsCount: number;
  examsCount: number;
  pendingHomeworksCount: number;
  pendingTodosCount: number;
};

export type WorkspacePageData = WorkspaceRecord &
  WorkspaceTabLabels & {
    homeworkCapabilities?: HomeworkCapabilities;
    calendarSubscriptionUrl?: string | null;
    calendarLinkState?: "ready" | "reauthenticate" | "unavailable";
    homeworks?: WorkspaceHomeworksData | null;
    locale: string;
    mainContentLabel: string;
    navStats?: WorkspaceNavStats | null;
    overview?: WorkspaceOverviewData | null;
    referenceNow?: Date | string | null;
    signedIn: boolean;
    subscribedSectionCount?: number | null;
    subscriptions?: WorkspaceSubscriptionsData | null;
    todos?: WorkspaceTodoItem[] | null;
    userMissing?: boolean;
  };

export type WorkspaceActionData =
  | (WorkspaceRecord & { error?: string })
  | null
  | undefined;

export type HomeViewerData = Pick<
  SignedWorkspaceData,
  | "signedIn"
  | "navStats"
  | "subscribedSectionCount"
  | "locale"
  | "overview"
  | "referenceNow"
  | "todos"
> & {
  copy: ReturnType<typeof getHomeViewerCopy>;
};
export type HomeLayoutLabels =
  WorkspaceHomepageCopy["publicWorkspace"]["layout"];

export type SignedWorkspaceData<
  Tab extends WorkspaceNavTabId = WorkspaceNavTabId,
> = WorkspacePageData & {
  tab: Tab;
  signedIn: true;
  userMissing?: false;
  navStats: NonNullable<WorkspacePageData["navStats"]>;
  overview: WorkspacePageData["overview"];
  homeworks: WorkspacePageData["homeworks"];
  subscriptions: WorkspacePageData["subscriptions"];
  todos: WorkspacePageData["todos"];
  calendarSubscriptionUrl: WorkspacePageData["calendarSubscriptionUrl"];
  subscribedSectionCount: NonNullable<
    WorkspacePageData["subscribedSectionCount"]
  >;
};

export type HomeworkItem = NonNullable<
  SignedWorkspaceData["homeworks"]
>["homeworkSummaries"][number];
export type TodoItem = NonNullable<SignedWorkspaceData["todos"]>[number];
export type SubscriptionsData = NonNullable<
  SignedWorkspaceData["subscriptions"]
>;
export type SubscribedSection =
  SubscriptionsData["subscriptions"][number]["sections"][number];
export type ExamRow = WorkspaceExamRow<SubscribedSection>;
export type CatalogLinkGroupEntry = {
  group: CatalogLinkDirectoryGroup;
  label: string;
  links: CatalogLinkItem[];
};
