import { fail, redirect } from "@sveltejs/kit";
import type { AppLocale } from "@/i18n/config";
import { getSectionDetailPageCopy } from "./section-detail-page-copy";
import { parseSectionJwId } from "./section-detail-params";

type SubscriptionAction = {
  locals: { authUser: App.Locals["authUser"]; locale: AppLocale };
  params: { jwId: string };
  request: Request;
};

function subscriptionAction(subscribed: boolean) {
  return async ({ request, locals, params }: SubscriptionAction) => {
    const copy = getSectionDetailPageCopy(locals.locale).sectionDetail;
    const userId = locals.authUser?.id ?? null;
    if (!userId) return fail(401, { error: copy.loginRequired });
    const jwId = parseSectionJwId(params.jwId);
    if (jwId === null) return fail(400, { error: copy.operationFailed });
    const { setUserSectionSubscriptionByJwId } = await import(
      "@/features/subscriptions/server/subscription-write-model"
    );
    const result = await setUserSectionSubscriptionByJwId({
      userId,
      sectionJwId: jwId,
      subscribed,
    });
    if (!result) return fail(404, { error: copy.operationFailed });
    throw redirect(303, new URL(request.url).pathname);
  };
}

export const subscribeSectionAction = subscriptionAction(true);
export const unsubscribeSectionAction = subscriptionAction(false);
