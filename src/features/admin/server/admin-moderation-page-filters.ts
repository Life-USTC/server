import { moderationTabs } from "@/features/admin/lib/moderation-display-types";

export function getModerationFilters(url: URL) {
  const tabParam = url.searchParams.get("tab") ?? "comments";
  const tab = moderationTabs.find((value) => value === tabParam) ?? "comments";
  const descriptionContentParam =
    url.searchParams.get("descriptionContent") ?? "withContent";
  const descriptionTargetParam =
    url.searchParams.get("descriptionTarget") ?? "all";

  return {
    tab,
    search: url.searchParams.get("search")?.trim() ?? "",
    status:
      url.searchParams.get("status")?.trim() ||
      (tab === "comments" ? "active" : "all"),
    descriptionContent: descriptionContentParam.trim() || "all",
    descriptionTarget: descriptionTargetParam.trim() || "all",
  };
}
