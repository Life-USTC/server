import * as z from "zod";

export const subscriptionKindSchema = z.enum([
  "regular",
  "auditor",
  "teaching_assistant",
]);
export type SubscriptionKind = z.infer<typeof subscriptionKindSchema>;
export type SubscriptionBadges = Record<
  Exclude<SubscriptionKind, "regular">,
  string
>;

export function subscriptionBadge(
  kind: SubscriptionKind | null | undefined,
  badges: SubscriptionBadges,
) {
  return kind && kind !== "regular" ? badges[kind] : undefined;
}
