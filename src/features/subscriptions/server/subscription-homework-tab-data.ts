import { homeworkDescriptionPreview } from "@/features/homeworks/server/homework-description-preview";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { listWorkspaceAssignments } from "./subscription-homework-list";
import { homeworkSummaryFromRecord } from "./subscription-homework-summary";
import type { HomeworkSummaryItem } from "./subscription-homework-types";
import {
  resolveSubscriptionScope,
  type SubscriptionScopeOptions,
} from "./subscription-memberships";
import { listSubscribedSectionOptions } from "./subscription-section-options";

export type { HomeworkSummaryItem };

export async function getHomeworksTabData(
  userId: string,
  locale = DEFAULT_LOCALE,
  options: SubscriptionScopeOptions = {},
) {
  const scope = await resolveSubscriptionScope(userId, options);
  const [sections, homeworks] = await Promise.all([
    listSubscribedSectionOptions(userId, locale, {
      sectionIds: scope.sectionIds,
    }),
    listWorkspaceAssignments(scope.subscriptionKinds, {
      locale,
      sectionIds: scope.sectionIds,
    }),
  ]);

  const homeworkSummaries = homeworks.map((homework) => {
    const summary = homeworkSummaryFromRecord(homework);
    return {
      ...summary,
      descriptionPreview: homeworkDescriptionPreview(summary.description),
    };
  });

  return { homeworkSummaries, sections };
}
