import { workspaceTabView } from "@/features/workspace/components/workspace-tab-view";
import type { PageLoad } from "./$types";

export const load = (async ({ data }) => ({
  ...data,
  panel: await workspaceTabView(data.tab),
})) satisfies PageLoad;
