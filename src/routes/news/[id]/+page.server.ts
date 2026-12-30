import { error } from "@sveltejs/kit";
import { readBriefs } from "@/features/agent/server/timeline";
import { publicationLocations } from "@/features/campus-map/server/publication-locations";
import { publicationPoster } from "@/features/publications/lib/publication-image-metadata";
import { findCampusReport } from "@/features/publications/server/publication-campus-report";
import { publicationTextHash } from "@/features/publications/server/publication-ingestion-keys";
import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import { getPublicPublicationById } from "@/features/publications/server/publication-public-read-service";
import { publicationDetailSummary } from "@/features/publications/server/publication-summary";
import { publicationOrganizerHrefs } from "@/features/young/server/organizer-profile";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import { updateSocialMetadata } from "@/lib/social-metadata";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const [layoutData, publication, briefs] = await Promise.all([
    event.parent(),
    getPublicPublicationById(event.params.id),
    readBriefs(prisma, [event.params.id]),
  ]);
  const copy = getPublicationPageCopy(event.locals.locale);
  if (!publication) {
    throw error(404, copy.notFoundDescription);
  }

  const { revision } = publication;
  const candidate = briefs.get(publication.id);
  const brief = candidate?.revisionId === revision.id ? candidate : undefined;
  if (brief?.items.some((item) => item.youngId))
    recordPublicDataDeadline(Date.now());
  const poster = publicationPoster(
    publication,
    copy.openImage,
    publicationTextHash,
  );
  const wechatMetadata =
    publication.source.organizationLevel === "wechat" &&
    revision.extractionMethod === "wechat-metadata" &&
    !revision.bodyMarkdown;
  if (wechatMetadata && revision.images.length === 1) {
    poster.cover = revision.images[0].url;
  }
  const { summary, description, category } =
    publicationDetailSummary(publication);
  const type = publication.publicationType === "news" ? copy.news : copy.notice;
  return {
    publication: {
      id: publication.id,
      brief,
      mapLinks: publicationLocations(revision),
      publicationType: publication.publicationType,
      topics: publication.topics,
      source: publication.source,
      organizerHref: (
        await publicationOrganizerHrefs([publication.source.id])
      ).get(publication.source.id),
      ...poster,
      wechatMetadata,
      campusReport:
        wechatMetadata && revision.sourcePageUrl
          ? await findCampusReport(publication, summary)
          : null,
      alsoPublishedIn: publication.alsoPublishedIn,
      revision: {
        title: revision.title,
        summary,
        author: revision.author,
        reporter: revision.reporter,
        editor: revision.editor,
        originalPublisher: revision.originalPublisher,
        category,
        publishedAt: revision.publishedAt,
        updatedAtSource: revision.updatedAtSource,
        sourcePageUrl: revision.sourcePageUrl,
        objects: revision.objects.filter((object) => object.kind === "asset"),
      },
    },
    newsExternalUnavailable: null,

    copy,
    socialMetadata: updateSocialMetadata(layoutData.socialMetadata, {
      description:
        description ||
        [
          type,
          publication.source.name,
          revision.publishedAt && formatShanghaiDate(revision.publishedAt),
        ]
          .filter(Boolean)
          .join(" · "),
      title: `${publication.revision.title} - ${copy.title}`,
    }),
  };
};
