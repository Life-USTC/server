import { selectCurrentSemesterFromList } from "@/features/catalog/lib/current-semester";
import { listSemesterOptions } from "@/features/catalog/server/academic-metadata-read-model";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  getUserSubscriptionKinds,
  type UserSubscriptionKindsSnapshot,
} from "./subscription-kind";
import {
  listSubscribedSectionsForSubscriptionsTab,
  subscriptionSectionFromRow,
} from "./subscription-tab-sections";

export async function getSubscriptionsTabData(
  userId: string,
  locale = DEFAULT_LOCALE,
  options: {
    includeExams?: boolean;
    referenceNow?: Date;
    sectionIds?: readonly number[];
    semesters?: ReturnType<typeof listSemesterOptions>;
    subscriptionKinds?: UserSubscriptionKindsSnapshot;
  } = {},
) {
  // Only reuse the same actor's request-local read; standalone or mismatched
  // callers still establish their own membership/RLS boundary.
  const kinds =
    options.subscriptionKinds?.userId === userId
      ? options.subscriptionKinds.kinds
      : await getUserSubscriptionKinds(userId);
  const sectionIds = options.sectionIds?.filter((id) => kinds.has(id)) ?? [
    ...kinds.keys(),
  ];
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
                const kind = kinds.get(row.id);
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
