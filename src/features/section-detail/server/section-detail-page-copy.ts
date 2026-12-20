import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";

const messages = {
  "en-us": enUsMessages,
  "zh-cn": zhCnMessages,
};

export function getSectionDetailPageCopy(locale: AppLocale) {
  const copy = messages[locale];
  return {
    common: {
      collectionView: copy.common.collectionView,
      error: copy.common.error,
      home: copy.common.home,
      sections: copy.common.sections,
      signIn: copy.common.signIn,
      undergraduateGraduate: copy.common.undergraduateGraduate,
      unknown: copy.common.unknown,
    },
    comments: {
      loadFailed: copy.comments.loadFailed,
      markdownGuide: copy.comments.markdownGuide,
      previewEmpty: copy.comments.previewEmpty,
      retry: copy.comments.retry,
      tabPreview: copy.comments.tabPreview,
      tabSectionTeacher: copy.comments.tabSectionTeacher,
      tabWrite: copy.comments.tabWrite,
    },
    descriptions: copy.descriptions,
    editor: {
      draftSignedOut: copy.editor.draftSignedOut,
      draftAccountChanged: copy.editor.draftAccountChanged,
    },
    homeworks: copy.homeworks,
    metadata: copy.metadata,
    roomMap: copy.roomMap,
    sectionDetail: {
      ...copy.sectionDetail,
      noSemester: copy.sections.noSemester,
      routeTabs: {
        timeline: copy.shell.detailNavigation.timeline,
        exams: copy.shell.detailNavigation.exams,
        schedule: copy.shell.detailNavigation.schedule,
        homework: copy.shell.detailNavigation.homework,
      },
      subscriptions: {
        manageSubscription: copy.subscriptions.manageSubscription,
        kindEditor: copy.subscriptions.kindEditor,
        unsubscribeTitle: copy.subscriptions.unsubscribeTitle,
        unsubscribeDescription: copy.subscriptions.unsubscribeDescription,
        cancelUnsubscribe: copy.subscriptions.cancelUnsubscribe,
        confirmUnsubscribe: copy.subscriptions.confirmUnsubscribe,
        optOutError: copy.subscriptions.optOutError,
      },
    },
  };
}

export type SectionSubscriptionCopy = ReturnType<
  typeof getSectionDetailPageCopy
>["sectionDetail"]["subscriptions"];
