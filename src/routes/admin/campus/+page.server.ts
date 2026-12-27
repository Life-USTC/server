import { fail } from "@sveltejs/kit";
import { ZodError } from "zod";
import { getOptionalTrimmedEnv } from "@/app-env";
import { requireAdminPage } from "@/features/admin/server/admin-page-auth";
import { controlKey } from "@/features/agent/server/jobs";
import { monitorPage } from "@/features/agent/server/monitor";
import { processingControl } from "@/features/agent/server/processing-control";
import { getMessages } from "@/i18n/messages.server";
import { prisma } from "@/lib/db/prisma";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ request, url, locals }) => {
  await requireAdminPage(request, { requireActive: true });
  const [results, control] = await Promise.all([
    monitorPage(prisma, url.searchParams),
    prisma.publicationAgentControl.findUnique({
      where: { key: controlKey },
      select: { enabledAt: true, dailyLimit: true, archiveDays: true },
    }),
  ]);
  const messages = getMessages(locals.locale);
  const { from, until, unknown, state, kind, changed, next, previous } =
    messages.campusUpdates;
  return {
    ...results,
    control: {
      active: Boolean(control?.enabledAt),
      dailyLimit: control?.dailyLimit ?? 200,
      archiveDays: control?.archiveDays ?? 0,
      configured: Boolean(getOptionalTrimmedEnv("DEEPSEEK_API_KEY")),
    },
    copy: messages.agentResults,
    campus: { from, until, unknown, state, kind, changed, next, previous },
  };
};

export const actions: Actions = {
  default: async ({ request, locals }) => {
    const admin = await requireAdminPage(request, {
      requireActive: true,
      requireRecent: true,
    });
    const form = await request.formData();
    if (
      form.get("operation") === "start" &&
      !getOptionalTrimmedEnv("DEEPSEEK_API_KEY")
    )
      return fail(503, { saved: false });
    try {
      await processingControl(
        prisma,
        { userId: admin.id, requestId: locals.requestId },
        form,
      );
      return { saved: true };
    } catch (e) {
      if (e instanceof ZodError) return fail(409, { saved: false });
      throw e;
    }
  },
};
