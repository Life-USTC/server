import { homeworkDescriptionPreview } from "@/features/homeworks/server/homework-description-preview";
import { listSectionHomeworks } from "@/features/homeworks/server/homework-list-read-model";
import type { SectionDetailPageData } from "@/features/section-detail/lib/section-detail-controller-types";

async function renderDescription(content: string) {
  const [{ renderEmbeddedMarkdown }, { campusReferenceMarkdownPlugins }] =
    await Promise.all([
      import("@/lib/components/markdown-preview-renderer"),
      import("@/features/markdown/lib/campus-reference-markdown"),
    ]);
  return renderEmbeddedMarkdown(content, {
    remarkPlugins: campusReferenceMarkdownPlugins,
  });
}

export async function getSectionHomeworkData(
  sectionId: number,
  userId: string | null,
  focusedHomeworkId?: string | null,
) {
  const { viewer, homeworks, subscriptionKind } = await listSectionHomeworks({
    sectionId,
    userId,
    focusedHomeworkId,
  });

  const homeworkData = {
    viewer,
    auditLogs: [],
    homeworks: await Promise.all(
      homeworks.map(async ({ item, content, focused }) => ({
        ...item,
        ...(focused && {
          ...focused,
          description: focused.description
            ? {
                ...focused.description,
                renderedHtml: await renderDescription(
                  focused.description.content,
                ),
              }
            : null,
        }),
        descriptionPreview: homeworkDescriptionPreview(content),
      })),
    ),
  } satisfies SectionDetailPageData["homeworkData"];
  return { homeworkData, subscriptionKind };
}
