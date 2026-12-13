import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";

export type WorkspacePageCopy = ReturnType<typeof getWorkspacePageCopy>;
export type AppPageCopy = WorkspacePageCopy;

function createWorkspacePageCopy(locale: AppLocale) {
  const copy = getMessages(locale);

  return {
    bus: {
      ...copy.bus,
      tableFilters: copy.common.tableFilters,
      applyFilters: copy.common.applyFilters,
      clear: copy.common.clear,
    },
    CalendarEventCard: copy.CalendarEventCard,
    common: copy.common,
    comments: copy.comments,
    workspace: {
      ...copy.workspace,
      roomMap: copy.roomMap,
    },
    homepage: copy.homepage,
    homeworks: copy.homeworks,
    metadata: copy.metadata.pages,
    myHomeworks: copy.myHomeworks,
    roomMap: copy.roomMap,
    sectionDetail: copy.sectionDetail,
    subscriptions: copy.subscriptions,
    todos: copy.todos,
    weather: copy.weather,
    youngEvents: copy.youngEvents,
  };
}

const workspaceCopyByLocale = {
  "zh-cn": createWorkspacePageCopy("zh-cn"),
  "en-us": createWorkspacePageCopy("en-us"),
};

export function getWorkspacePageCopy(locale: AppLocale) {
  return workspaceCopyByLocale[locale];
}

// Home and Calendar render the same timeline. Only Home needs to send its
// labels separately, after the private viewer request resolves.
export function getCalendarTimelineCopy(copy: WorkspacePageCopy) {
  const { sectionDetail, common, homeworks } = copy;
  return {
    CalendarEventCard: copy.CalendarEventCard,
    common: { courses: common.courses, sections: common.sections },
    sectionDetail: {
      classEvent: sectionDetail.classEvent,
      examTypeMidterm: sectionDetail.examTypeMidterm,
      examTypeFinal: sectionDetail.examTypeFinal,
    },
    homeworks: {
      noCompletionRequired: homeworks.noCompletionRequired,
      overdueLabel: homeworks.overdueLabel,
    },
    todos: { priority: copy.todos.priority },
  };
}

export function getHomeViewerCopy(copy: WorkspacePageCopy) {
  const { workspace, subscriptions, youngEvents } = copy;
  const { nav, linkHub } = workspace;
  return {
    ...getCalendarTimelineCopy(copy),
    subscriptions: { noSubscriptions: subscriptions.noSubscriptions },
    workspace: {
      calendarLoadFailed: workspace.calendarLoadFailed,
      focus: workspace.focus,
      stack: workspace.stack,
      todayAction: workspace.todayAction,
      termSelection: workspace.termSelection,
      viewAll: workspace.viewAll,
      nav: {
        calendar: { title: nav.calendar.title },
        exams: { title: nav.exams.title },
        homeworks: { title: nav.homeworks.title },
        subscriptions: { title: nav.subscriptions.title },
        todos: { title: nav.todos.title },
      },
      linkHub: {
        pin: linkHub.pin,
        unpin: linkHub.unpin,
        pinFailedDescription: linkHub.pinFailedDescription,
      },
    },
    youngEvents: {
      eventName: youngEvents.eventName,
      workspace: {
        loading: youngEvents.workspace.loading,
        retry: youngEvents.workspace.retry,
      },
    },
  };
}

export function getYoungCalendarPageCopy(locale: AppLocale) {
  const { youngEvents, workspace, sectionDetail } = getMessages(locale);
  return {
    youngEvents,
    workspace: {
      calendarViewLabel: workspace.calendarViewLabel,
      calendarDay: {
        next: workspace.calendarDay.next,
        prev: workspace.calendarDay.prev,
      },
      calendarWeek: {
        next: workspace.calendarWeek.next,
        prev: workspace.calendarWeek.prev,
      },
    },
    sectionDetail: {
      nextMonth: sectionDetail.nextMonth,
      previousMonth: sectionDetail.previousMonth,
    },
  };
}

export function getAnonymousHomePageCopy(locale: AppLocale) {
  const copy = getMessages(locale);
  return {
    homepage: {
      actions: copy.homepage.actions,
      appIconAlt: copy.homepage.appIconAlt,
      information: copy.homepage.information,
      personal: {
        ...copy.homepage.personal,
        linksTitle: copy.workspace.linkHub.title,
      },
      publicWorkspace: copy.homepage.publicWorkspace,
      subtitle: copy.homepage.subtitle,
      title: copy.homepage.title,
    },
    metadata: {
      home: copy.metadata.pages.home,
    },
    weather: {
      locationNames: copy.weather.locationNames,
      title: copy.weather.title,
    },
  };
}

export function getPublicBusPageCopy(locale: AppLocale) {
  const copy = getMessages(locale);
  return {
    bus: {
      ...copy.bus,
      tableFilters: copy.common.tableFilters,
      applyFilters: copy.common.applyFilters,
      clear: copy.common.clear,
    },
    workspace: {
      nav: {
        bus: copy.workspace.nav.bus,
      },
    },
    metadata: {
      home: copy.metadata.pages.home,
    },
  };
}

export function getPublicLinksPageCopy(locale: AppLocale) {
  const copy = getMessages(locale);
  return {
    common: {
      tableFilters: copy.common.tableFilters,
      applyFilters: copy.common.applyFilters,
      filterTitle: copy.common.filterTitle,
      clear: copy.common.clear,
    },
    workspace: {
      linkHub: copy.workspace.linkHub,
      nav: { links: copy.workspace.nav.links },
    },
  };
}
