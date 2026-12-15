import type { WorkspaceNavTabId } from "@/features/workspace/lib/workspace-nav";
import {
  type AppPageCopy,
  getCalendarTimelineCopy,
  getHomeViewerCopy,
} from "@/lib/shell/page-copy";

export {
  getAnonymousHomePageCopy,
  getPublicBusPageCopy,
  getPublicLinksPageCopy,
} from "@/lib/shell/page-copy";

function editorLabels(comments: AppPageCopy["comments"]) {
  const {
    markdownGuide,
    markdownModeLabel,
    previewEmpty,
    tabPreview,
    tabWrite,
  } = comments;
  return {
    markdownGuide,
    markdownModeLabel,
    previewEmpty,
    tabPreview,
    tabWrite,
  };
}

// The same personal calendar link is available on Calendar and Subscriptions.
function calendarLinkLabels(section: AppPageCopy["sectionDetail"]) {
  return {
    calendarSheetDescription: section.calendarSheetDescription,
    calendarSheetTitle: section.calendarSheetTitle,
    close: section.close,
    copied: section.copied,
    copyToClipboard: section.copyToClipboard,
    learnMoreAboutICalendar: section.learnMoreAboutICalendar,
    subscriptionMissing: section.subscriptionMissing,
    subscriptionPrivacyNote: section.subscriptionPrivacyNote,
    subscriptionUrlDescription: section.subscriptionUrlDescription,
    subscriptionUrlLabel: section.subscriptionUrlLabel,
    viewAllSubscriptions: section.viewAllSubscriptions,
  };
}

// Keep the tab and its labels together so consumers narrow both at once.
export function workspaceTabLabels(
  tab: WorkspaceNavTabId,
  labels: AppPageCopy,
) {
  const { common, workspace, sectionDetail: section, subscriptions } = labels;
  const { notAvailable } = workspace;
  switch (tab) {
    case "todos":
      return {
        tab,
        copy: {
          common,
          todos: labels.todos,
          comments: editorLabels(labels.comments),
          workspace: {
            completedStatus: workspace.completedStatus,
            pendingStatus: workspace.pendingStatus,
          },
          sectionDetail: { dateTBD: section.dateTBD },
        },
      } as const;
    case "homeworks":
      return {
        tab,
        copy: {
          common,
          homeworks: labels.homeworks,
          myHomeworks: labels.myHomeworks,
          comments: editorLabels(labels.comments),
          workspace: { notAvailable },
          sectionDetail: { dateTBD: section.dateTBD },
          CalendarEventCard: { homework: labels.CalendarEventCard.homework },
        },
      } as const;
    case "subscriptions":
      return {
        tab,
        copy: {
          common,
          subscriptions: { ...subscriptions, ...labels.sectionCredits },
          workspace: { notAvailable },
          sectionDetail: {
            ...calendarLinkLabels(section),
            moreDetails: section.moreDetails,
            noTeachersListed: section.noTeachersListed,
            teachers: section.teachers,
          },
        },
      } as const;
    case "exams":
      return {
        tab,
        copy: {
          common,
          workspace: {
            nav: { exams: workspace.nav.exams },
            notAvailable,
            roomMap: labels.roomMap,
          },
          subscriptions: {
            browseCourses: subscriptions.browseCourses,
            browseSections: subscriptions.browseSections,
            courseName: subscriptions.courseName,
            section: subscriptions.section,
          },
          sectionDetail: {
            examBatch: section.examBatch,
            examCount: section.examCount,
            examDate: section.examDate,
            examDateTBD: section.examDateTBD,
            examEndTime: section.examEndTime,
            examEvent: section.examEvent,
            examMode: section.examMode,
            examStartTime: section.examStartTime,
            examTime: section.examTime,
            examType: section.examType,
            examTypeFinal: section.examTypeFinal,
            examTypeMidterm: section.examTypeMidterm,
            moreDetails: section.moreDetails,
            room: section.room,
            roomTbd: section.roomTbd,
          },
        },
      } as const;
    case "calendar": {
      const timeline = getCalendarTimelineCopy(labels);
      const { manage, loading, retry } = labels.youngEvents.workspace;
      return {
        tab,
        copy: {
          ...timeline,
          common: { ...timeline.common, userNotFound: common.userNotFound },
          sectionDetail: {
            ...timeline.sectionDetail,
            ...calendarLinkLabels(section),
            nextMonth: section.nextMonth,
            previousMonth: section.previousMonth,
            timelineWeekLabels: section.timelineWeekLabels,
          },
          subscriptions: {
            calendarRecovery: subscriptions.calendarRecovery,
            iCalLink: subscriptions.iCalLink,
            kindBadge: subscriptions.kindBadge,
            optOutRetry: subscriptions.optOutRetry,
          },
          workspace: {
            calendarAgendaEmpty: workspace.calendarAgendaEmpty,
            calendarLoadFailed: workspace.calendarLoadFailed,
            calendarMoreActions: workspace.calendarMoreActions,
            calendarNavigationLabel: workspace.calendarNavigationLabel,
            todayAction: workspace.todayAction,
          },
          youngEvents: { workspace: { manage, loading, retry } },
        },
      } as const;
    }
    case "overview":
      return { tab, copy: getHomeViewerCopy(labels) } as const;
  }
}

export type WorkspaceTabLabels = ReturnType<typeof workspaceTabLabels>;
export type CalendarLinkLabels = ReturnType<typeof calendarLinkLabels>;
