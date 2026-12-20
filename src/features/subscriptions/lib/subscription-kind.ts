import * as z from "zod";
import { subscriptionKinds } from "./subscription-kinds";

export const subscriptionKindSchema = z.enum(subscriptionKinds);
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
