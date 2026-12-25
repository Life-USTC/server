import { getOptionalTrimmedEnv } from "@/app-env";
import { getMessages } from "@/i18n/messages.server";
import { isViewerIndependentPublicPath } from "@/lib/cloudflare/public-ssr-gateway";
import { hasPersonalList } from "@/lib/navigation/directory";
import {
  buildLayoutCopy,
  layoutUserSummary,
} from "@/lib/shell/layout-server-data";
import { isPublicNavigationPath } from "@/lib/shell/public-navigation-contract";
import { getPublicOrigin } from "@/lib/site-url";
import { buildSocialMetadata } from "@/lib/social-metadata";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals, url }) => {
  const copy = buildLayoutCopy(locals.locale);
  const pages = getMessages(locals.locale).metadata.publicPages;
  const metadata = pages[url.pathname as keyof typeof pages];
  const analyticsId = getOptionalTrimmedEnv("PUBLIC_GA_MEASUREMENT_ID");
  const resolveViewerOnClient =
    !hasPersonalList(url.searchParams) &&
    (locals.publicSsr ||
      url.pathname === "/" ||
      isViewerIndependentPublicPath(url.pathname) ||
      isPublicNavigationPath(url.pathname));
  const user = resolveViewerOnClient
    ? null
    : layoutUserSummary(locals.authUser);

  return {
    shellTemplate: "standard" as const,

    locale: locals.locale,
    googleAnalyticsMeasurementId:
      analyticsId &&
      /^G-[A-Z0-9]+$/u.test(analyticsId) &&
      url.origin === getPublicOrigin()
        ? analyticsId
        : undefined,
    copy,
    socialMetadata: buildSocialMetadata({
      canonicalPath: url.pathname,
      description: metadata?.description ?? copy.description,
      imageAlt: copy.metadata.social.imageAlt,
      locale: locals.locale,
      origin: url.origin,
      title: metadata?.title ?? copy.metadata.title,
    }),
    user,
    resolveViewerOnClient,
  };
};
