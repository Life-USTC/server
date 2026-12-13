import { apiClient } from "@/lib/api/client";
import type { SubscriptionKind } from "./subscription-kind";

export async function saveSubscriptionKind(
  jwId: number,
  kind: SubscriptionKind,
) {
  const { response } = await apiClient.PATCH(
    `/api/workspace/subscriptions/${jwId}`,
    {
      body: { kind },
      // The dialog cannot be dismissed while it waits for confirmation.
      signal: AbortSignal.timeout(15_000),
    },
  );
  return response.ok;
}
