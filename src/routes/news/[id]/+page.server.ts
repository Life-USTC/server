import { error, redirect } from "@sveltejs/kit";
import { itemState, sourceExcerpts } from "@/features/agent/lib/timeline";
import { readBriefs } from "@/features/agent/server/timeline";
import { publicationLocations } from "@/features/campus-map/server/publication-locations";
import { publicationPoster } from "@/features/publications/lib/publication-image-metadata";
import {
  publicationDetailHref,
  publicationScene,
} from "@/features/publications/lib/publication-page-navigation";
import { highlightPublicationBody } from "@/features/publications/server/publication-body-highlights";
import { findCampusReport } from "@/features/publications/server/publication-campus-report";
import { publicationTextHash } from "@/features/publications/server/publication-ingestion-keys";
import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import { getPublicPublicationById } from "@/features/publications/server/publication-public-read-service";
import { publicationDetailSummary } from "@/features/publications/server/publication-summary";
import { publicationOrganizerHrefs } from "@/features/young/server/organizer-profile";
import { youngEventImageUrl } from "@/features/young/server/young-event-image-service";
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
  if (!publication) {
    const copy = getPublicationPageCopy(event.locals.locale);
    throw error(404, copy.notFoundDescription);
  }
  if (publicationScene(event.url.pathname) !== publication.publicationType) {
    redirect(
      307,
      publicationDetailHref(
        publication.id,
        event.url.searchParams.get("from"),
        publication.publicationType,
      ),
    );
  }
  const copy = getPublicationPageCopy(
    event.locals.locale,
    publication.publicationType,
  );

  const { revision } = publication;
  const candidate = briefs.get(publication.id);
  const brief = candidate?.revisionId === revision.id ? candidate : undefined;
  const sessionIds =
    brief?.items.flatMap((item) => (item.youngId ? [item.youngId] : [])) ?? [];
  if (brief && sessionIds.length) {
    recordPublicDataDeadline(Date.now());
    const events = await prisma.youngEvent.findMany({
      where: { youngId: { in: sessionIds }, sourceMissing: false },
      select: {
        youngId: true,
        name: true,
        startAt: true,
        endAt: true,
        location: true,
        imageUrl: true,
      },
    });
    for (const item of brief.items) {
      if (!item.youngId) continue;
      const event = events.find((event) => event.youngId === item.youngId);
      if (!event) {
        item.youngId = null;
        continue;
      }
      item.youngEvent = {
        ...event,
        imageUrl: event.imageUrl ? youngEventImageUrl(event.imageUrl) : null,
      };
      if (item.change === "announcement")
        item.state = itemState(
          {
            change: item.change,
            startsAt: event.startAt,
            endsAt: event.endAt,
            startDay: false,
            endDay: false,
          },
          new Date(),
        );
    }
  }
  const poster = publicationPoster(
    publication,
    copy.openImage,
    publicationTextHash,
  );
  // A correction belongs to its own source. Never mark its text on an older article.
  // Prefer the short highlights. A supporting statement can span the whole paragraph.
  const excerpts = brief?.items.every((i) => i.publicationId === publication.id)
    ? brief.highlights.length
      ? brief.highlights
      : sourceExcerpts(
          [],
          brief.items.filter((i) => !i.imageId),
        )
    : [];
  const highlighted = highlightPublicationBody(
    poster.renderedBodyHtml,
    excerpts,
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
      renderedBodyHtml: highlighted.html,
      inlineExcerpts:
        highlighted.matched > 0 && highlighted.matched === excerpts.length,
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
