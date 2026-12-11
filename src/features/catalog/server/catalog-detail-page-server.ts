import { error, redirect } from "@sveltejs/kit";
import {
  type CatalogDetailTab,
  isCatalogDetailTab,
  resolveCatalogDetailTabQueryRedirect,
} from "@/features/catalog/lib/catalog-detail-tab";
import { catalogPrimaryName } from "@/features/catalog/lib/catalog-list-display";
import {
  buildCourseStructuredData,
  buildTeacherStructuredData,
  serializeStructuredData,
} from "@/features/catalog/lib/catalog-structured-data";
import { buildCatalogDetailHeader } from "@/features/catalog/lib/course-detail-display";
import { PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT } from "@/features/catalog/server/academic-query-includes";
import { getCoursePage } from "@/features/catalog/server/course-page-data";
import { getTeacherPage } from "@/features/catalog/server/teacher-page-data";
import { readPublicCourseDescriptionByJwId } from "@/features/descriptions/server/descriptions-server";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { buildPaginatedResponse } from "@/lib/pagination";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import {
  buildSocialMetadata,
  formatSocialMetadataMessage,
} from "@/lib/social-metadata";
import { loadCatalogDetailCommentsData } from "./catalog-detail-comments";
import {
  getCourseDetailCopy,
  getTeacherDetailCopy,
} from "./catalog-detail-copy";
import { parseSectionHistoryPage } from "./catalog-section-history-pagination";

export type CourseDetailRouteSection = CatalogDetailTab;
export type TeacherDetailRouteSection = CatalogDetailTab;

type CourseDetailPageInput = {
  locals: App.Locals;
  params: { jwId: string; section?: string };
  request: Request;
  url: URL;
};

type TeacherDetailPageInput = {
  locals: App.Locals;
  params: { id: string; section?: string };
  request: Request;
  url: URL;
};

async function loadCourseDetailPageData({
  locals,
  params,
  request,
  url,
}: CourseDetailPageInput) {
  const segment = url.pathname.split("/")[4];
  const detailSection = isCatalogDetailTab(segment) ? segment : "introduction";
  const tabQueryRedirect = resolveCatalogDetailTabQueryRedirect(
    request,
    "courses",
  );
  if (tabQueryRedirect) {
    redirect(308, tabQueryRedirect);
  }

  const copy = getCourseDetailCopy(locals.locale);
  const jwId = Number(params.jwId);
  if (!Number.isInteger(jwId)) error(404, copy.notFound.description);
  const sectionsPage = parseSectionHistoryPage(
    url.searchParams.get("sectionsPage"),
  );
  const [core, viewer, descriptionRead] = await Promise.all([
    runCloudflareTraceSpan(
      "catalog.detail.core",
      { "catalog.detail.kind": "course" },
      () => getCoursePage(jwId, locals.locale, sectionsPage),
    ),
    runCloudflareTraceSpan(
      "catalog.detail.viewer",
      {
        "catalog.detail.kind": "course",
        "user.authenticated": false,
      },
      () => getViewerContext({ userId: null }),
    ),
    detailSection === "introduction"
      ? runCloudflareTraceSpan(
          "catalog.detail.course.description.query",
          { "catalog.detail.kind": "course" },
          () => readPublicCourseDescriptionByJwId(jwId),
        ).then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        )
      : null,
  ]);
  if (!core) error(404, copy.notFound.description);
  const { course, officialProfile } = core;
  if (course.jwId !== jwId) {
    const redirectUrl = new URL(
      `/catalog/courses/${course.jwId}${segment ? `/${detailSection}` : ""}`,
      url.origin,
    );
    for (const [key, value] of url.searchParams) {
      if (key === "tab") continue;
      redirectUrl.searchParams.append(key, value);
    }
    redirect(308, `${redirectUrl.pathname}${redirectUrl.search}`);
  }
  if (descriptionRead && "error" in descriptionRead)
    throw descriptionRead.error;
  const live = descriptionRead?.value;
  const displayName = catalogPrimaryName(course) || course.code;
  // A live lookup can see an imported Course ID before the cached core does.
  const { commentsData, descriptionData } =
    course.id > 0 && live?.courseId === course.id
      ? {
          commentsData: null,
          descriptionData: {
            description: live.description,
            history: [],
            viewer,
          },
        }
      : await runCloudflareTraceSpan(
          "catalog.detail.comments",
          { "catalog.detail.kind": "course" },
          () =>
            loadCatalogDetailCommentsData({
              includeDescription: detailSection === "introduction",
              includeDescriptionHistory: false,
              targetId: course.id,
              type: "course",
              viewer,
            }),
        );
  const socialMetadata = buildSocialMetadata({
    canonicalPath: url.pathname,
    description: formatSocialMetadataMessage(
      copy.metadata.social.courseDescription,
      { code: course.code, name: displayName },
    ),
    imageAlt: copy.metadata.social.imageAlt,
    locale: locals.locale,
    origin: url.origin,
    title: `${displayName} (${course.code}) - Life@USTC`,
  });
  return {
    course,
    locale: locals.locale,
    copy,
    officialProfile: detailSection === "introduction" ? officialProfile : null,
    descriptionData,
    commentsData,
    detailSection,
    sectionsPagination: buildPaginatedResponse(
      course.sections,
      sectionsPage,
      PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT,
      course._count.sections,
    ).pagination,
    socialMetadata,
    header: {
      ...buildCatalogDetailHeader(
        course,
        locals.locale,
        copy.metadata.pages.courseDetail,
        course.code,
      ),
      structuredDataJson: serializeStructuredData(
        buildCourseStructuredData({
          canonicalUrl: socialMetadata.canonicalUrl,
          code: course.code,
          description: descriptionData.description.content,
          labels: {
            collection: copy.common.courses,
            home: copy.common.home,
          },
          name: displayName,
        }),
      ),
    },
  };
}

export function loadCourseDetailPage(input: CourseDetailPageInput) {
  return runCloudflareTraceSpan(
    "catalog.detail.data_load",
    { "catalog.detail.kind": "course" },
    () => loadCourseDetailPageData(input),
  );
}

async function loadTeacherDetailPageData({
  locals,
  params,
  request,
  url,
}: TeacherDetailPageInput) {
  const segment = url.pathname.split("/")[4];
  const detailSection = isCatalogDetailTab(segment) ? segment : "introduction";
  const tabQueryRedirect = resolveCatalogDetailTabQueryRedirect(
    request,
    "teachers",
  );
  if (tabQueryRedirect) {
    redirect(308, tabQueryRedirect);
  }

  const copy = getTeacherDetailCopy(locals.locale);
  const id = Number(params.id);
  if (!Number.isInteger(id)) error(404, copy.notFound.description);
  const sectionsPage = parseSectionHistoryPage(
    url.searchParams.get("sectionsPage"),
  );
  const [teacher, viewer] = await Promise.all([
    runCloudflareTraceSpan(
      "catalog.detail.core",
      { "catalog.detail.kind": "teacher" },
      () => getTeacherPage(id, locals.locale, sectionsPage),
    ),
    runCloudflareTraceSpan(
      "catalog.detail.viewer",
      {
        "catalog.detail.kind": "teacher",
        "user.authenticated": false,
      },
      () => getViewerContext({ userId: null }),
    ),
  ]);
  if (!teacher) error(404, copy.notFound.description);
  const displayName = catalogPrimaryName(teacher);
  const { commentsData, descriptionData } = await runCloudflareTraceSpan(
    "catalog.detail.comments",
    { "catalog.detail.kind": "teacher" },
    () =>
      loadCatalogDetailCommentsData({
        includeDescription: detailSection === "introduction",
        includeDescriptionHistory: false,
        targetId: teacher.id,
        type: "teacher",
        viewer,
      }),
  );
  const socialMetadata = buildSocialMetadata({
    canonicalPath: url.pathname,
    description: formatSocialMetadataMessage(
      copy.metadata.social.teacherDescription,
      { name: displayName },
    ),
    imageAlt: copy.metadata.social.imageAlt,
    locale: locals.locale,
    origin: url.origin,
    title: `${formatSocialMetadataMessage(copy.metadata.pages.teacherDetail, {
      name: displayName,
    })} - Life@USTC`,
  });
  return {
    teacher,
    locale: locals.locale,
    copy,
    descriptionData,
    commentsData,
    detailSection,
    sectionsPagination: buildPaginatedResponse(
      teacher.sections,
      sectionsPage,
      PUBLIC_DETAIL_SECTION_PREVIEW_LIMIT,
      teacher._count.sections,
    ).pagination,
    socialMetadata,
    header: {
      ...buildCatalogDetailHeader(
        teacher,
        locals.locale,
        copy.metadata.pages.teacherDetail,
      ),
      structuredDataJson: serializeStructuredData(
        buildTeacherStructuredData({
          canonicalUrl: socialMetadata.canonicalUrl,
          labels: {
            collection: copy.common.teachers,
            home: copy.common.home,
          },
          name: displayName,
        }),
      ),
    },
  };
}

export function loadTeacherDetailPage(input: TeacherDetailPageInput) {
  return runCloudflareTraceSpan(
    "catalog.detail.data_load",
    { "catalog.detail.kind": "teacher" },
    () => loadTeacherDetailPageData(input),
  );
}
