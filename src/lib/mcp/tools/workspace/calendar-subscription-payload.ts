import type { getUserCalendarSubscription } from "@/features/subscriptions/server/subscription-read-model";
import { summarizeCalendarSubscriptionBrief } from "@/lib/mcp/tools/workspace/calendar-summary";

export function getCalendarSubscriptionMutationPayload(
  subscription: NonNullable<
    Awaited<ReturnType<typeof getUserCalendarSubscription>>
  >,
  mode: "default" | "full",
) {
  if (mode === "full") {
    return {
      ...summarizeCalendarSubscriptionBrief(subscription),
      ...subscription,
    };
  }
  return summarizeCalendarSubscriptionBrief(subscription);
}
