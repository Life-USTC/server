import enUsMessages from "../../../messages/en-us.json";
import zhCnMessages from "../../../messages/zh-cn.json";

const layoutMessages = {
  "en-us": {
    accessibility: enUsMessages.accessibility,
    admin: enUsMessages.admin,
    common: enUsMessages.common,
    globalSearch: enUsMessages.globalSearch,
    homepage: enUsMessages.homepage,
    language: enUsMessages.language,
    workspace: enUsMessages.workspace,

    metadata: enUsMessages.metadata,
    notFound: enUsMessages.notFound,
    publications: enUsMessages.publications,
    profile: enUsMessages.profile,
    theme: enUsMessages.theme,
    weather: enUsMessages.weather,
    youngEvents: enUsMessages.youngEvents,
    settingsNav: enUsMessages.settings.nav,
    shell: enUsMessages.shell,
  },
  "zh-cn": {
    accessibility: zhCnMessages.accessibility,
    admin: zhCnMessages.admin,
    common: zhCnMessages.common,
    globalSearch: zhCnMessages.globalSearch,
    homepage: zhCnMessages.homepage,
    language: zhCnMessages.language,
    workspace: zhCnMessages.workspace,
    metadata: zhCnMessages.metadata,
    notFound: zhCnMessages.notFound,
    publications: zhCnMessages.publications,
    profile: zhCnMessages.profile,
    theme: zhCnMessages.theme,
    weather: zhCnMessages.weather,
    youngEvents: zhCnMessages.youngEvents,
    settingsNav: zhCnMessages.settings.nav,
    shell: zhCnMessages.shell,
  },
};

type LayoutLocale = keyof typeof layoutMessages;

export type LayoutUserInput = {
  id: string;
  image?: string | null;
  isAdmin?: boolean;
  name?: string | null;
  username?: unknown;
} | null;

function createLayoutCopy(locale: LayoutLocale) {
  const messages = layoutMessages[locale];
  return {
    description: messages.metadata.description,
    metadata: {
      social: messages.metadata.social,
      title: messages.metadata.title,
    },
    nav: {
      courses: messages.shell.destinations.courses,
      overview: messages.workspace.nav.overview.title,
      settings: messages.metadata.pages.settings,
      uploads: messages.metadata.pages.uploads,
      sections: messages.shell.destinations.sections,
      teachers: messages.common.teachers,
      rooms: messages.metadata.pages.rooms,
      calendar: messages.workspace.nav.calendar.title,
      bus: messages.workspace.nav.bus.title,
      subscriptions: messages.shell.destinations.subscriptions,
      activityNotifications: messages.workspace.nav.activityNotifications.title,
      homeworks: messages.workspace.nav.homeworks.title,
      exams: messages.workspace.nav.exams.title,
      links: messages.workspace.nav.links.title,
      news: messages.publications.title,
      newsSources: messages.publications.sourcesTitle,
      backToNews: messages.publications.backToList,
      todos: messages.workspace.nav.todos.title,
      transitMap: messages.metadata.pages.busMap,
      weather: messages.weather.title,
      youngEvents: messages.youngEvents.title,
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
        accounts: messages.settingsNav.accounts.title,
        authorizations: messages.settingsNav.authorizations.title,
        danger: messages.settingsNav.danger.title,
        preferences: messages.settingsNav.preferences.title,
        profile: messages.settingsNav.profile.title,
        security: messages.settingsNav.security.title,
      },
      admin: {
        title: messages.admin.title,
        moderation: messages.admin.moderationTitle,
        users: messages.admin.usersTitle,
        oauth: messages.admin.oauthTitle,
        bus: messages.admin.busTitle,
        queues: messages.admin.queues,
      },
      activityViews: {
        events: messages.youngEvents.workspace.events,
        organizers: messages.youngEvents.workspace.organizers,
        notifications: messages.youngEvents.workspace.notifications,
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
      mobileApp: messages.homepage.actions.mobileApp,
    },
    shell: {
      primaryDestinations: messages.shell.primaryDestinations,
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
    language: messages.language,
    theme: messages.theme,
    globalSearch: messages.globalSearch,
  };
}

const copyByLocale = {
  "en-us": createLayoutCopy("en-us"),
  "zh-cn": createLayoutCopy("zh-cn"),
};
export function buildLayoutCopy(locale: LayoutLocale) {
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
