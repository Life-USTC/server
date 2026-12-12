import { error, redirect } from "@sveltejs/kit";
import {
  isSettingsTab,
  settingsTabCompatibilityRedirectHref,
} from "@/features/settings/lib/settings-tabs";
import { settingsPageActions } from "@/features/settings/server/settings-page-actions";
import { loadSettingsPage } from "@/features/settings/server/settings-page-load";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({
  locals,
  params,
  request,
  url,
}) => {
  const tab = params.tab ?? "profile";
  if (!isSettingsTab(tab)) error(404, "Settings page not found");

  const compatibilityHref = settingsTabCompatibilityRedirectHref(
    url,
    request.method,
  );
  if (compatibilityHref) {
    redirect(308, compatibilityHref);
  }

  return loadSettingsPage({ locals, request, tab, url });
};
export const actions: Actions = settingsPageActions;
