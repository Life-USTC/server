export const FEATURE_OPERATION_LABELS = {
  feature: [
    "catalog.search",
    "catalog.course",
    "catalog.section",
    "catalog.teacher",
    "workspace.overview",
    "workspace.subscription",
    "workspace.homework",
    "community.section-homework",
    "account.activity",
  ],
  operation: [
    "view",
    "list",
    "get",
    "search",
    "match",
    "create",
    "update",
    "delete",
    "set_completion",
    "import",
    "batch",
  ],
  protocol: ["web", "rest", "graphql", "mcp"],
  surface: ["web", "mcp", "unknown"],
  authMode: ["anonymous", "session", "oauth", "unknown"],
  outcome: ["success", "rejected", "error", "unknown"],
  errorClass: [
    "none",
    "invalid_input",
    "unauthorized",
    "forbidden",
    "not_found",
    "conflict",
    "rate_limited",
    "dependency",
    "internal",
    "unknown",
  ],
} as const;

export type FeatureOperationDimensions = {
  [Key in keyof typeof FEATURE_OPERATION_LABELS]: (typeof FEATURE_OPERATION_LABELS)[Key][number];
};
