import type { WorkspacePageData } from "../lib/workspace-controller-types";

// Universal load resolves the active component before SSR and hydration.
// Only the selected tab's UI and dependencies are sent to the browser.
export async function workspaceTabView({ data }: { data: WorkspacePageData }) {
  switch (data.tab) {
    case "calendar":
      return {
        ...data,
        Component: (await import("./CalendarTab.svelte")).default,
      } as const;
    case "homeworks":
      return {
        ...data,
        Component: (await import("./HomeworksTab.svelte")).default,
      } as const;
    case "todos":
      return {
        ...data,
        Component: (await import("./TodosTab.svelte")).default,
      } as const;
    case "exams":
      return {
        ...data,
        Component: (await import("./ExamsTab.svelte")).default,
      } as const;
    case "subscriptions":
      return {
        ...data,
        Component: (await import("./SubscriptionsTab.svelte")).default,
      } as const;
    case "overview":
      return { ...data, Component: null } as const;
  }
}

export type WorkspaceTabView = Awaited<ReturnType<typeof workspaceTabView>>;
