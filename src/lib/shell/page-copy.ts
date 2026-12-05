import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../messages/en-us.json";
import zhCnMessages from "../../../messages/zh-cn.json";

const messages = {
  "zh-cn": zhCnMessages,
  "en-us": enUsMessages,
} satisfies Record<AppLocale, typeof enUsMessages>;

export type WorkspacePageCopy = ReturnType<typeof getWorkspacePageCopy>;
export type AppPageCopy = WorkspacePageCopy;

function createWorkspacePageCopy(locale: AppLocale) {
  const copy = messages[locale];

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

export function getYoungCalendarPageCopy(locale: AppLocale) {
  const { youngEvents, workspace, sectionDetail } = messages[locale];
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
  const copy = messages[locale];
  return {
    homepage: {
      actions: copy.homepage.actions,
      appIconAlt: copy.homepage.appIconAlt,
      information: copy.homepage.information,
      personal: copy.homepage.personal,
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
  const copy = messages[locale];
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
  const copy = messages[locale];
  return {
    workspace: {
      linkHub: copy.workspace.linkHub,
      nav: {
        links: copy.workspace.nav.links,
      },
    },
    metadata: {
      home: copy.metadata.pages.home,
    },
  };
}
