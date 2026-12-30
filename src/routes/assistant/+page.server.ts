import { fail, redirect } from "@sveltejs/kit";
import { ZodError } from "zod";
import { BudgetExceeded } from "@/features/agent/server/accounting";
import {
  AssistantConflict,
  act,
  assistantKey,
  checkActor,
  instruction,
  NoAccess,
  readConversation,
} from "@/features/agent/server/web-assistant";
import { ReminderError } from "@/features/workspace/server/reminder-settings";
import { readWorkspaceDraft } from "@/features/workspace/server/workspace-page-server";
import { getMessages } from "@/i18n/messages.server";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { checkUserMutationRateLimit } from "@/lib/security/user-mutation-rate-limit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, request, setHeaders }) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl("/assistant"));
  try {
    await checkActor(
      { userId, locale: locals.locale, headers: request.headers },
      true,
    );
  } catch (e) {
    if (e instanceof NoAccess) redirect(303, buildSignInPageUrl("/assistant"));
    throw e;
  }
  return {
    userId,
    copy: getMessages(locals.locale).assistant,
    available: !!assistantKey(),
    thread: await readConversation(userId),
  };
};

export const actions: Actions = {
  default: async (event) => {
    const draft = await readWorkspaceDraft(event);
    if ("status" in draft) return draft;
    const { userId, messages, form } = draft;
    const c = messages.assistant;
    form.delete("expectedUserId");
    if (new Set(form.keys()).size !== [...form].length)
      return fail(400, { error: c.invalid });
    const input = instruction.safeParse(Object.fromEntries(form));
    if (!input.success) return fail(400, { error: c.invalid });
    const allowed = await checkUserMutationRateLimit({
      userId,
      host: event.url.host,
      action: "assistant:write",
    });
    if (!allowed.allowed) return fail(429, { error: c.limited });
    try {
      await act(
        { userId, headers: event.request.headers, locale: event.locals.locale },
        input.data,
        event.request.signal,
      );
    } catch (e) {
      if (e instanceof NoAccess || e instanceof AssistantConflict)
        return fail(409, { error: c.changed });
      if (e instanceof BudgetExceeded) return fail(429, { error: c.limited });
      if (e instanceof ReminderError || e instanceof ZodError)
        return fail(400, { error: c.invalid });
      return fail(502, { error: c.error });
    }
    redirect(
      303,
      input.data.action === "erase" ? "/assistant" : "/assistant#latest",
    );
  },
};
