import { isSignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-type-guards";
import type { WorkspacePageData } from "@/features/workspace/lib/workspace-controller-types";
import type { PageLoad } from "./$types";

async function management(data: WorkspacePageData | null) {
  if (!data || !isSignedWorkspaceData(data) || data.tab !== "subscriptions")
    return null;
  const [tools, actions] = await Promise.all([
    import("@/features/workspace/components/SubscriptionsTab.svelte"),
    import("@/features/workspace/components/SectionRoleActions.svelte"),
  ]);
  return { data, Tools: tools.default, Actions: actions.default };
}

export const load: PageLoad = async ({ data }) => ({
  ...data,
  management: await management(data.joined),
});
