import { SUSPENSION_DURATION_OPTIONS } from "@/features/admin/constants";

type ModerationCopy = Record<string, string>;

export function buildCommentStatusOptions(copy: ModerationCopy) {
  return [
    ["active", copy.statusActive],
    ["softbanned", copy.statusSoftbanned],
    ["deleted", copy.statusDeleted],
  ] as const;
}

export function buildSuspensionDurationOptions(copy: ModerationCopy) {
  return SUSPENSION_DURATION_OPTIONS.map((option) => ({
    value: option.value,
    label: copy[option.labelKey],
  }));
}
