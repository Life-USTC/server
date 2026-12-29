import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";

export type LayoutUserInput = {
  id: string;
  image?: string | null;
  isAdmin?: boolean;
  name?: string | null;
  username?: unknown;
} | null;

function createLayoutCopy(locale: AppLocale) {
  const messages = getMessages(locale);
  return {
    analytics: messages.legal.analytics,
    description: messages.metadata.description,
    metadata: {
      social: messages.metadata.social,
      title: messages.metadata.title,
    },
    nav: {
      saved: messages.shell.destinations.saved,
      courses: messages.shell.destinations.courses,
      overview: messages.workspace.nav.overview.title,
      settings: messages.metadata.pages.settings,
      uploads: messages.metadata.pages.uploads,
      sections: messages.shell.destinations.sections,
      teachers: messages.common.teachers,
      calendar: messages.workspace.nav.calendar.title,
      campusMap: messages.shell.campusMap,
      bus: messages.workspace.nav.bus.title,
      subscriptions: messages.shell.destinations.subscriptions,
      activityFavorites: messages.shell.destinations.activityFavorites,
      homeworks: messages.workspace.nav.homeworks.title,
      exams: messages.workspace.nav.exams.title,
      links: messages.shell.destinations.links,
      news: messages.shell.destinations.news,
      notices: messages.shell.destinations.notices,
      items: locale === "zh-cn" ? "事项" : "Items",
      allPublications: messages.publications.title,
      publicationList: messages.publications.listView,
      campusUpdates: messages.campusUpdates.title,
      newsSources: messages.publications.sourcesTitle,
      backToNews: messages.publications.backToList,
      todos: messages.workspace.nav.todos.title,
      weather: messages.shell.destinations.weather,
      youngEvents: messages.shell.destinations.youngEvents,
      youngActivities: messages.youngEvents.activitiesTitle,
      youngCalendar: messages.youngEvents.calendarTitle,
      youngOrganizers: messages.youngEvents.organizersTitle,
      mobileApp: messages.metadata.pages.mobileApp,
      prestoBot: messages.metadata.pages.prestoBot,
      mcp: messages.shell.discovery.mcpLabel,
      cli: messages.metadata.pages.cli,
      groups: messages.shell.groups,
      hub: messages.shell.hub,
      settingsSections: {
        accounts: messages.settings.nav.accounts.title,
        authorizations: messages.settings.nav.authorizations.title,
        danger: messages.settings.nav.danger.title,
        preferences: messages.settings.nav.preferences.title,
        profile: messages.settings.nav.profile.title,
        security: messages.settings.nav.security.title,
      },
      admin: {
        title: messages.admin.title,
        moderation: messages.admin.moderationTitle,
        users: messages.admin.usersTitle,
        campus: messages.agentResults.title,
        oauth: messages.admin.oauthTitle,
        queues: messages.admin.queues,
      },
    },
    menu: {
      home: messages.common.home,
      me: messages.common.me,
      personalPage: messages.shell.personalPage,
      settings: messages.metadata.pages.settings,
      signIn: messages.common.signIn,
      signOut: messages.profile.signOut,
    },
    footer: {
      locale: messages.shell.locale,
      terms: messages.common.terms,
      privacy: messages.common.privacy,
      usageGuide: messages.common.usageGuide,
    },
    shell: {
      primaryDestinations: messages.shell.primaryDestinations,
      directory: messages.shell.directory,
      sectionRemoval: {
        unsubscribeTitle: messages.subscriptions.unsubscribeTitle,
        unsubscribeDescription: messages.subscriptions.unsubscribeDescription,
        cancelUnsubscribe: messages.subscriptions.cancelUnsubscribe,
        confirmUnsubscribe: messages.subscriptions.confirmUnsubscribe,
        optOutError: messages.subscriptions.optOutError,
      },
      discovery: messages.shell.discovery,
      detailNavigation: messages.shell.detailNavigation,
      closeNavigation: messages.shell.closeNavigation,
      backToApp: messages.shell.backToApp,
      backToHome: messages.common.backToHome,
      footerNavigation: messages.common.footerNavigation,
      loading: messages.common.loading,
      menu: messages.shell.menu,
      primaryNavigation: messages.common.primaryNavigation,
      profileMenu: messages.common.profileMenu,
      inboxLabel: messages.inbox.title,
      inboxUnread: messages.inbox.unreadNav,
      scrollRegion: messages.shell.scrollRegion,
      skipToMainContent: messages.accessibility.skipToMainContent,
      theme: messages.shell.theme,
      toggleSidebar: messages.shell.toggleSidebar,
      expandSidebar: messages.shell.expandSidebar,
      viewRootNavigation: messages.shell.viewRootNavigation,
      returnToSection: messages.shell.returnToSection,
    },
    errorPage: {
      backHome: messages.common.backToHome,
      error: messages.common.error,
      notFoundDescription: messages.notFound.description,
      notFoundTitle: messages.notFound.title,
      retryDescription: messages.common.errorPageRetryDescription,
      somethingWentWrong: messages.common.errorPageTitle,
      tryAgain: messages.common.tryAgain,
    },
    // These must remain available if the optional renderer cannot load.
    contentStatus: {
      previewLabel: messages.comments.previewLabel,
      previewFailed: messages.comments.previewFailed,
      loadFailed: messages.comments.loadFailed,
      retry: messages.comments.retry,
    },
    language: messages.language,
    theme: messages.theme,
    globalSearch: messages.globalSearch,
  };
}

const copyByLocale = {
  "en-us": createLayoutCopy("en-us"),
  "zh-cn": createLayoutCopy("zh-cn"),
};
export function buildLayoutCopy(locale: AppLocale) {
  return copyByLocale[locale];
}

export type LayoutCopy = ReturnType<typeof buildLayoutCopy>;

export type LayoutUserSummary = {
  id: string;
  image: string | null;
  isAdmin: boolean;
  name: string | null;
  username: string | null;
} | null;

export function layoutUserSummary(
  user: LayoutUserInput | null | undefined,
): LayoutUserSummary {
  return user
    ? {
        id: user.id,
        name: user.name ?? null,
        image: user.image ?? null,
        isAdmin: Boolean(user.isAdmin),
        username: typeof user.username === "string" ? user.username : null,
      }
    : null;
}
