import type { WorkspaceNavTabId } from "@/features/workspace/lib/workspace-nav";

// Universal load resolves the active component before SSR and hydration.
// Only the selected tab's UI and dependencies are sent to the browser.
export async function workspaceTabView(tab: WorkspaceNavTabId) {
  switch (tab) {
    case "calendar":
      return {
        tab,
        Component: (await import("./CalendarTab.svelte")).default,
      } as const;
    case "homeworks":
      return {
        tab,
        Component: (await import("./HomeworksTab.svelte")).default,
      } as const;
    case "todos":
      return {
        tab,
        Component: (await import("./TodosTab.svelte")).default,
      } as const;
    case "exams":
      return {
        tab,
        Component: (await import("./ExamsTab.svelte")).default,
      } as const;
    case "subscriptions":
      return {
        tab,
        Component: (await import("./SubscriptionsTab.svelte")).default,
      } as const;
    case "overview":
      return null;
  }
}

export type WorkspaceTabView = Awaited<ReturnType<typeof workspaceTabView>>;
