import { toSectionCompactDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import { getUserCalendarSubscriptionPreview } from "@/features/subscriptions/server/subscription-calendar-read-model";
import { SECTION_SUBSCRIPTION_NOTE } from "@/features/subscriptions/server/subscription-read-model";
import { listSubscribedCalendarSectionPage } from "@/features/subscriptions/server/subscription-section-page";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  getUserId,
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import type {
  CalendarSubscriptionArgs,
  ToolExtra,
} from "./calendar-subscription-tool-types";
import { summarizeCalendarSection } from "./calendar-summary-sections";

export async function getMyCalendarSubscriptionTool(
  { locale = DEFAULT_LOCALE, mode }: CalendarSubscriptionArgs,
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const userId = getUserId(extra.http?.authInfo);
  const subscription = await getUserCalendarSubscriptionPreview(userId, locale);
  if (!subscription) {
    return jsonToolResult({
      success: false,
      error: "not_found",
      message: "User not found",
    });
  }

  return jsonToolResult(
    {
      subscription:
        resolvedMode === "full"
          ? subscription
          : {
              ...subscription,
              currentSemesterSections: subscription.currentSemesterSections.map(
                summarizeCalendarSection,
              ),
            },
      hint:
        locale === "zh-cn"
          ? "用 workspace_subscription_list 按学期分页查看订阅。个人日历链接在 Life@USTC 的日历界面获取。"
          : "Use workspace_subscription_list to page through a term. Get the personal feed link in the Life@USTC calendar.",
    },
    { mode: resolvedMode },
  );
}

export async function listMySubscribedSectionsTool(
  {
    locale = DEFAULT_LOCALE,
    mode,
    semesterId,
    page,
    limit,
  }: CalendarSubscriptionArgs & {
    semesterId?: number;
    page: number;
    limit: number;
  },
  extra: ToolExtra,
) {
  const { data, pagination } = await listSubscribedCalendarSectionPage(
    getUserId(extra.http?.authInfo),
    { semesterId, pagination: { page, pageSize: limit } },
  );

  return jsonToolResult(
    {
      sections: data.map(({ kind, section }) => ({
        ...toSectionCompactDto(section, locale),
        kind,
      })),
      pagination,
      note: SECTION_SUBSCRIPTION_NOTE,
      ...(page < pagination.totalPages
        ? {
            hint:
              locale === "zh-cn"
                ? `保持其他筛选条件，传 page=${page + 1} 查看下一页。`
                : `Keep the filters and pass page=${page + 1} for the next page.`,
          }
        : {}),
    },
    { mode: resolveMcpMode(mode) },
  );
}
