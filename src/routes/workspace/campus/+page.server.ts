import { fail, redirect } from "@sveltejs/kit";
import { updateWatch } from "@/features/workspace/server/campus-watches";
import { loadInbox } from "@/features/workspace/server/inbox-page";
import { ReminderError } from "@/features/workspace/server/reminder-settings";
import { readWorkspaceDraft } from "@/features/workspace/server/workspace-page-server";
import { getViewerAuthDataForUserId } from "@/lib/auth/viewer-context";
import { checkUserMutationRateLimit } from "@/lib/security/user-mutation-rate-limit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = loadInbox;

export const actions: Actions = {
  default: async (event) => {
    const draft = await readWorkspaceDraft(event);
    if ("status" in draft) return draft;
    const { form, userId, messages } = draft;
    const viewer = await getViewerAuthDataForUserId(userId);
    if (!viewer || viewer.suspension)
      return fail(403, { error: messages.inbox.watches.failed });
    const limit = await checkUserMutationRateLimit({
      userId,
      host: new URL(event.request.url).host,
      action: "campus.watch:write",
    });
    if (!limit.allowed)
      return fail(429, { error: messages.inbox.watches.failed });
    const action = form.get("action");
    const occurrence = String(form.get("occurrence") ?? "");
    try {
      await updateWatch(userId, {
        action,
        occurrence,
        version: form.get("version") ?? undefined,
      });
    } catch (e) {
      if (e instanceof ReminderError)
        return fail(e.status, { error: messages.inbox.watches.failed });
      throw e;
    }
    redirect(
      303,
      action === "unfollow"
        ? "/workspace/campus"
        : `/workspace/campus?occurrence=${encodeURIComponent(occurrence)}`,
    );
  },
};
