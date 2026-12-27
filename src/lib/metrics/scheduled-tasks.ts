// Several tasks share a cron. Use these names for dispatch, logs and metrics.
export const scheduledTasks = {
  agentSearchEmbeddings: "agent-search-embeddings",
  authAndAuditRetention: "auth-and-audit-retention",
  favoriteSnapshot: "favorite-snapshot",
  eventDestinations: "event-destinations",
  personalReminders: "personal-reminders",
  publicationEmbeddings: "publication-embeddings",
  publicationAgent: "publication-agent",
  publicationAnalysis: "publication-analysis",
  uploadPendingCleanup: "upload-pending-cleanup",
  weatherGaoxin: "weather-refresh-ustc-gaoxin",
  weatherMain: "weather-refresh-ustc-main",
  weatherReminders: "weather-reminders",
  workspaceNotifications: "workspace-notifications",
} as const;

export type ScheduledTask =
  (typeof scheduledTasks)[keyof typeof scheduledTasks];
const names = new Set<string>(Object.values(scheduledTasks));

export function scheduledTaskName(task: string) {
  return names.has(task) ? task : "unknown";
}
