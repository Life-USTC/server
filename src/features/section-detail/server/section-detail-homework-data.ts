import { homeworkDescriptionPreview } from "@/features/homeworks/server/homework-description-preview";
import {
  getSectionHomeworkDetail,
  listSectionHomeworks,
} from "@/features/homeworks/server/homework-list-read-model";
import type { SectionDetailPageData } from "@/features/section-detail/lib/section-detail-controller-types";

type SectionHomeworkDetail = NonNullable<
  Awaited<ReturnType<typeof getSectionHomeworkDetail>>
>["homework"];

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

async function renderSectionHomeworkDetail(homework: SectionHomeworkDetail) {
  const { section: _section, ...scopedHomework } = homework;
  return {
    ...scopedHomework,
    description: scopedHomework.description
      ? {
          ...scopedHomework.description,
          renderedHtml: await renderDescription(
            scopedHomework.description.content ?? "",
          ),
        }
      : null,
  };
}

export async function getSectionHomeworkData(
  sectionId: number,
  userId: string | null,
  focusedHomeworkId?: string | null,
) {
  const [result, detail] = await Promise.all([
    listSectionHomeworks({
      sectionIds: [sectionId],
      userId,
    }),
    focusedHomeworkId
      ? getSectionHomeworkDetail({
          homeworkId: focusedHomeworkId,
          userId,
          includeHistory: false,
        })
      : Promise.resolve(null),
  ]);
  const focusedDetail =
    detail?.homework.sectionId === sectionId ? detail : null;

  const renderedDetail =
    focusedDetail &&
    result.homeworks.some((item) => item.id === focusedDetail.homework.id)
      ? await renderSectionHomeworkDetail(focusedDetail.homework)
      : null;
  const homeworks = result.homeworks.map(({ description, ...summary }) => ({
    ...(renderedDetail?.id === summary.id ? renderedDetail : summary),
    descriptionPreview: homeworkDescriptionPreview(description?.content),
  }));

  return {
    viewer: result.viewer,
    auditLogs: [],
    homeworks,
  } satisfies SectionDetailPageData["homeworkData"];
}
