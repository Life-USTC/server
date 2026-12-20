import { selectCurrentSemesterFromList } from "@/features/catalog/lib/current-semester";
import { listSemesterOptions } from "@/features/catalog/server/academic-metadata-read-model";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  resolveSubscriptionScope,
  type SubscriptionScopeOptions,
} from "./subscription-memberships";
import {
  listSubscribedSectionsForSubscriptionsTab,
  subscriptionSectionFromRow,
} from "./subscription-tab-sections";

export async function getSubscriptionsTabData(
  userId: string,
  locale = DEFAULT_LOCALE,
  options: SubscriptionScopeOptions & {
    includeExams?: boolean;
    referenceNow?: Date;
    semesters?: ReturnType<typeof listSemesterOptions>;
  } = {},
) {
  const { sectionIds, subscriptionKinds } = await resolveSubscriptionScope(
    userId,
    options,
  );
  const [sections, semesters] = await Promise.all([
    listSubscribedSectionsForSubscriptionsTab(userId, locale, {
      includeExams: options.includeExams,
      sectionIds,
    }),
    options.semesters ?? listSemesterOptions(),
  ]);

  return {
    subscriptions:
      sections.length > 0
        ? [
            {
              id: userId,
              sections: sections.flatMap((row) => {
                const kind = subscriptionKinds.kinds.get(row.id);
                return kind === undefined
                  ? []
                  : [{ ...subscriptionSectionFromRow(row), kind }];
              }),
            },
          ]
        : [],
    semesters: semesters.map((semester) => ({
      id: semester.id,
      nameCn: semester.nameCn,
      startDate: semester.startDate
        ? toShanghaiIsoString(semester.startDate)
        : null,
      endDate: semester.endDate ? toShanghaiIsoString(semester.endDate) : null,
    })),
    currentSemesterId:
      selectCurrentSemesterFromList(
        semesters,
        options.referenceNow ?? new Date(),
      )?.id ?? null,
    userId,
  };
}

export type SubscriptionsTabData = Awaited<
  ReturnType<typeof getSubscriptionsTabData>
>;
