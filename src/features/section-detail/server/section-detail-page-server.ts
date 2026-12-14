import { redirect } from "@sveltejs/kit";
import {
  buildSectionStructuredData,
  serializeStructuredData,
} from "@/features/catalog/lib/catalog-structured-data";
import { catalogNotFound } from "@/features/catalog/server/catalog-not-found";
import { primaryName } from "@/features/section-detail/lib/display";
import { resolveSectionDetailTabQueryRedirect } from "@/features/section-detail/lib/section-detail-tab";
import { getSectionPage } from "@/features/section-detail/server/section-page-data";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { buildSocialMetadata } from "@/lib/social-metadata";
import { formatMessage } from "@/shared/lib/format-message";
import { getSectionDetailPageCopy } from "./section-detail-page-copy";
import { parseSectionJwId } from "./section-detail-params";

export {
  subscribeSectionAction,
  unsubscribeSectionAction,
} from "./section-detail-subscription-actions";

type SectionDetailPageInput = {
  locals: App.Locals;
  params: { jwId: string; section?: string };
  request: Request;
  url: URL;
};

async function loadSectionDetailPageData({
  locals,
  params,
  request,
  url,
}: SectionDetailPageInput) {
  const tabQueryRedirect = resolveSectionDetailTabQueryRedirect(request);
  if (tabQueryRedirect) {
    redirect(308, tabQueryRedirect);
  }

  const jwId = parseSectionJwId(params.jwId);
  if (jwId === null) catalogNotFound(locals.locale, "sections");
  const focusedHomeworkId = url.searchParams.get("homeworkId");

  const userId = null;
  const [pageData, viewer] = await Promise.all([
    runCloudflareTraceSpan(
      "catalog.detail.core",
      { "catalog.detail.kind": "section" },
      () => getSectionPage(jwId, locals.locale),
    ),
    runCloudflareTraceSpan(
      "catalog.detail.viewer",
      {
        "catalog.detail.kind": "section",
        "user.authenticated": Boolean(userId),
      },
      () => getViewerContext({ includeAdmin: true, userId }),
    ),
  ]);
  if (!pageData) catalogNotFound(locals.locale, "sections");
  const { description, section } = pageData;
  const { metadata, ...copy } = getSectionDetailPageCopy(locals.locale);
  const courseName = primaryName(section.course) || section.code;
  const homeworkData = {
    auditLogs: [],
    homeworks: [],
    viewer: {
      isAdmin: false,
      isAuthenticated: false,
      isSuspended: false,
      userId: null,
    },
  };
  const descriptionData = { description, history: [], viewer };
  const names = { code: section.code, name: courseName };
  const sectionName = formatMessage(metadata.pages.sectionDetail, names);
  const socialMetadata = buildSocialMetadata({
    canonicalPath: `/catalog/sections/${section.jwId}`,
    description: formatMessage(metadata.social.sectionDescription, names),
    imageAlt: metadata.social.imageAlt,
    locale: locals.locale,
    origin: url.origin,
    title: `${sectionName} - Life@USTC`,
  });
  return {
    section,
    locale: locals.locale,
    copy,
    officialProfile: pageData.officialProfile,
    descriptionData,
    homeworkData,
    focusedHomeworkId,
    homeworkView:
      url.searchParams.get("homeworkView") === "list" ? "list" : "cards",
    showSubscribeDialog:
      section.retiredAt === null && url.searchParams.get("subscribe") === "1",
    socialMetadata,
    structuredDataJson: serializeStructuredData(
      buildSectionStructuredData({
        canonicalUrl: socialMetadata.canonicalUrl,
        course: {
          jwId: section.course.jwId,
          name: courseName,
        },
        description: descriptionData.description.content,
        instructors: section.teachers.map((teacher) => ({
          id: teacher.id,
          name: primaryName(teacher),
        })),
        labels: {
          collection: copy.common.sections,
          home: copy.common.home,
        },
        name: sectionName,
      }),
    ),
    viewer: {
      signedIn: Boolean(userId),
      isSubscribed: false,
    },
  };
}

export function loadSectionDetailPage(input: SectionDetailPageInput) {
  return runCloudflareTraceSpan(
    "catalog.detail.data_load",
    { "catalog.detail.kind": "section" },
    () => loadSectionDetailPageData(input),
  );
}
