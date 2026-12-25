import { redirect } from "@sveltejs/kit";
import { locate } from "@/features/campus-map/server/locations";
import {
  buildSectionStructuredData,
  serializeStructuredData,
} from "@/features/catalog/lib/catalog-structured-data";
import { catalogNotFound } from "@/features/catalog/server/catalog-not-found";
import { primaryName } from "@/features/section-detail/lib/display";
import { resolveSectionDetailTabQueryRedirect } from "@/features/section-detail/lib/section-detail-tab";
import { getSectionPage } from "@/features/section-detail/server/section-page-data";
import { createAnonymousViewerContext } from "@/lib/auth/viewer-context-data";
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

  const pageData = await runCloudflareTraceSpan(
    "catalog.detail.core",
    { "catalog.detail.kind": "section" },
    () => getSectionPage(jwId, locals.locale),
  );
  if (!pageData) catalogNotFound(locals.locale, "sections");
  const { description, section } = pageData;
  const places = new Map(
    [
      ...new Set(section.schedules.map((s) => s.customPlace).filter(Boolean)),
    ].map((label) => {
      const matches = locate(
        label?.replace(/^([东西]校区)体育场$/, "$1运动场"),
        true,
      );
      return [label, matches.length === 1 ? matches[0] : null] as const;
    }),
  );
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
  const descriptionData = {
    description,
    history: [],
    viewer: createAnonymousViewerContext(),
  };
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
    section: {
      ...section,
      schedules: section.schedules.map((schedule) => ({
        ...schedule,
        place: places.get(schedule.customPlace),
      })),
    },
    locale: locals.locale,
    copy,
    officialProfile: pageData.officialProfile,
    descriptionData,
    homeworkData,
    focusedHomeworkId,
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
      signedIn: false,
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
