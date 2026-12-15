import { subscriptionBadge } from "@/features/subscriptions/lib/subscription-kind";
import { getUserSubscriptionKinds } from "@/features/subscriptions/server/subscription-kind";
import { listSubscribedWorkspaceSections } from "@/features/subscriptions/server/subscription-read-model";
import { getMessages } from "@/i18n/messages.server";
import { resolveWorkspaceSections } from "./workspace-helpers";
import type { resolveWorkspaceOverviewContext } from "./workspace-overview-context";
import { buildOverviewSemesterLists } from "./workspace-overview-semesters";
import type { OverviewDataOptions } from "./workspace-overview-types";

type WorkspaceOverviewContext = Awaited<
  ReturnType<typeof resolveWorkspaceOverviewContext>
>;
type WorkspaceSemesterContext = WorkspaceOverviewContext["semesterContext"];
type WorkspaceSemester = WorkspaceOverviewContext["semesters"][number];

export async function resolveWorkspaceOverviewSectionScope(input: {
  calendarMode: "preview" | "semester";
  calendarSemesterId: OverviewDataOptions["calendarSemesterId"];
  currentSemester: WorkspaceSemesterContext["currentSemester"];
  gridSemesterRow: WorkspaceSemesterContext["gridSemesterRow"];
  isCalendarSemesterFromUrlValid: boolean;
  locale: string;
  scheduleDateEnd: WorkspaceSemesterContext["scheduleDateEnd"];
  scheduleDateStart: WorkspaceSemesterContext["scheduleDateStart"];
  sectionIds: OverviewDataOptions["sectionIds"];
  semesters: WorkspaceSemester[];
  userId: string;
}) {
  const messages = getMessages(input.locale);
  const [sections, kinds] = await Promise.all([
    listSubscribedWorkspaceSections(input.userId, {
      locale: input.locale,
      dateFrom: input.scheduleDateStart,
      dateTo: input.scheduleDateEnd,
      detailSemesterIds:
        input.calendarMode === "preview"
          ? undefined
          : [input.currentSemester?.id, input.gridSemesterRow?.id].filter(
              (id): id is number => id != null,
            ),
      sectionIds: input.sectionIds,
    }),
    getUserSubscriptionKinds(input.userId),
  ]);
  const allSections = sections.map((section) => ({
    ...section,
    badge: subscriptionBadge(
      kinds.get(section.id),
      messages.subscriptions.kindBadge,
    ),
  }));

  const {
    hasAnySelection,
    hasCurrentTermSelection,
    workspaceSections: currentTermSections,
    workspaceSectionIds: currentTermSectionIds,
  } = resolveWorkspaceSections(allSections, input.currentSemester);

  const workspaceSections =
    input.calendarMode === "preview" ? allSections : currentTermSections;
  const workspaceSectionIds =
    input.calendarMode === "preview"
      ? allSections.map((section) => section.id)
      : currentTermSectionIds;
  const sectionsForCalendarGrid =
    input.calendarMode === "preview"
      ? allSections
      : input.gridSemesterRow
        ? allSections.filter(
            (section) => section.semester?.id === input.gridSemesterRow?.id,
          )
        : [];

  const homeworkSectionIds =
    input.calendarMode === "semester" &&
    input.isCalendarSemesterFromUrlValid &&
    input.calendarSemesterId != null
      ? sectionsForCalendarGrid.map((section) => section.id)
      : workspaceSectionIds;

  const { calendarSemesterNavList, calendarSemesterPicker } =
    buildOverviewSemesterLists({
      allSections,
      semesters: input.semesters,
    });

  return {
    calendarSemesterNavList,
    calendarSemesterPicker,
    currentTermName: input.currentSemester?.nameCn ?? null,
    workspaceSections,
    hasAnySelection,
    hasCurrentTermSelection,
    homeworkSectionIds,
    sectionsForCalendarGrid,
  };
}
