import { redirect, type ServerLoadEvent } from "@sveltejs/kit";
import { providerNames } from "@/features/auth/server/signin-page-copy";
import { getCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import { getSubscribedSectionIds } from "@/features/subscriptions/server/subscription-read-model-shared";
import { buildWelcomeStepUrl } from "@/features/welcome/lib/welcome-steps";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { getSessionFromHeaders } from "@/lib/auth/core";
import { authPrisma } from "@/lib/db/auth-prisma";
import { prisma } from "@/lib/db/prisma";
import { resolveWelcomeCallbackUrl } from "./welcome-callback-url";
import { completeWelcomeProfile } from "./welcome-complete-action";
import { refreshWelcomeOAuthProfile } from "./welcome-oauth-refresh-action";
import { getWelcomeCopy } from "./welcome-page-copy";

const REFRESHABLE_PROVIDERS = new Set(["github", "google", "oidc"]);

export const loadWelcomePage = async ({
  locals,
  request,
  url,
}: ServerLoadEvent) => {
  const callbackUrl = resolveWelcomeCallbackUrl(
    url.searchParams.get("callbackUrl"),
  );
  const session = await getSessionFromHeaders(request.headers);
  const user = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          name: true,
          username: true,
          image: true,
          profilePictures: true,
        },
      })
    : null;

  if (!user) {
    throw redirect(
      303,
      buildSignInPageUrl(
        `${url.pathname}?callbackUrl=${encodeURIComponent(callbackUrl)}`,
      ),
    );
  }

  const { locale } = locals;
  const { welcome, profile, accessibility, subscriptions } =
    getWelcomeCopy(locale);
  if (!user.name || !user.username) {
    // Only the auth client can read linked providers.
    const accounts = await authPrisma.account.findMany({
      where: { userId: user.id },
      select: { provider: true },
    });
    const names = providerNames(locale);
    const providers = new Set(accounts.map(({ provider }) => provider));
    return {
      step: "profile" as const,
      callbackUrl,
      user,
      copy: { welcome, profile, accessibility },
      oauthProviders: [...providers]
        .filter((id) => REFRESHABLE_PROVIDERS.has(id))
        .map((id) => ({ id, name: names[id as keyof typeof names] ?? id })),
      oauthRefreshed: url.searchParams.get("oauthRefreshed") === "1",
    };
  }

  const step = url.searchParams.get("step");
  if (step === "subscriptions") {
    const [semesters, currentSemester, subscribedSectionIds] =
      await Promise.all([
        prisma.semester.findMany({
          select: { id: true, nameCn: true },
          orderBy: { jwId: "desc" },
          take: 20,
        }),
        getCurrentSemester(),
        getSubscribedSectionIds(user.id),
      ]);
    return {
      step: "subscriptions" as const,
      callbackUrl,
      nextUrl: buildWelcomeStepUrl("finish", callbackUrl),
      userId: user.id,
      copy: { welcome, subscriptions },
      locale,
      semesters,
      subscribedSectionIds,
      defaultSemesterId: currentSemester?.id ?? null,
    };
  }

  if (step === "finish") {
    return {
      step: "finish" as const,
      callbackUrl,
      backUrl: buildWelcomeStepUrl("subscriptions", callbackUrl),
      copy: { welcome },
    };
  }

  throw redirect(303, callbackUrl);
};

export const welcomeActions = {
  complete: completeWelcomeProfile,
  refreshOAuth: refreshWelcomeOAuthProfile,
};
