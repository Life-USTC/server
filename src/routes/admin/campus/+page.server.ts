import { fail } from "@sveltejs/kit";
import { ZodError } from "zod";
import { getOptionalTrimmedEnv } from "@/app-env";
import { requireAdminPage } from "@/features/admin/server/admin-page-auth";
import { monitorPage } from "@/features/agent/server/monitor";
import { processingControl } from "@/features/agent/server/processing-control";
import { getMessages } from "@/i18n/messages.server";
import { prisma } from "@/lib/db/prisma";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ request, url, locals }) => {
  await requireAdminPage(request, { requireActive: true });
  return {
    ...(await monitorPage(prisma, url.searchParams)),
    asOf: new Date(),
    configured: Boolean(getOptionalTrimmedEnv("DEEPSEEK_API_KEY")),
    locale: locals.locale,
    copy: getMessages(locals.locale).agentMonitor,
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
