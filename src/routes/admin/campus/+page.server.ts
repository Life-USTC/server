import { fail } from "@sveltejs/kit";
import { ZodError } from "zod";
import { getOptionalTrimmedEnv } from "@/app-env";
import { requireAdminPage } from "@/features/admin/server/admin-page-auth";
import {
  ReviewConflict,
  reviewAction,
  reviewPage,
  reviewStatuses,
} from "@/features/agent/server/review";
import { getMessages } from "@/i18n/messages.server";
import { prisma } from "@/lib/db/prisma";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ request, url, locals }) => {
  await requireAdminPage(request);
  return {
    ...(await reviewPage(prisma, url.searchParams)),
    states: reviewStatuses,
    configured: Boolean(getOptionalTrimmedEnv("DEEPSEEK_API_KEY")),
    locale: locals.locale,
    copy: getMessages(locals.locale).campusReview,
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
      await reviewAction(
        prisma,
        { userId: admin.id, requestId: locals.requestId },
        form,
      );
      return { saved: true };
    } catch (e) {
      if (e instanceof ReviewConflict || e instanceof ZodError)
        return fail(409, { saved: false });
      throw e;
    }
  },
};
