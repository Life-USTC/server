import { redirect } from "@sveltejs/kit";
import { workspacePageActions } from "@/features/workspace/server/workspace-page-actions";
import { legacyCollectionHref } from "@/lib/navigation/directory";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url }) =>
  redirect(308, legacyCollectionHref(url));

// Retain the original POST actions for already-open clients.
export const actions = workspacePageActions;
