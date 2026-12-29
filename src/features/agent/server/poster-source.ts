import { noticeActivityId } from "@/features/activities/lib/activity";
import { itemInterval, type Proposal, type Statement } from "./analysis";
import {
  groundedInterval,
  titleContradictsSchedule,
} from "./schedule-evidence";

type Article = {
  title: string;
  body: string;
  publishedAt?: Date | null;
  imageIds?: string[];
};
export type PosterSource = {
  article: Article;
  item: Statement;
  imageId: string;
  subject: string;
};

function compact(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]+/gu, "");
}

// Display a whole title that both reads support, falling back to the
// publisher's own headline. Never promote isolated words from the poster.
function supportedSubject(subject: string, item: Statement, article: Article) {
  const key = compact(subject);
  if (key.length < 4) return;
  if (
    [article.title, item.title, item.evidence].some((s) =>
      compact(s).includes(key),
    )
  )
    return subject;
}

export function posterSource(
  proposed: Statement,
  article: Article,
  draft: Proposal,
): PosterSource | undefined {
  const { imageId, kind, evidence } = proposed;
  if (
    !imageId ||
    !article.imageIds?.includes(imageId) ||
    !draft.imageIds.includes(imageId) ||
    (proposed.youngId && !draft.eventChoices?.includes(proposed.youngId)) ||
    (proposed.related &&
      (kind !== "activity" ||
        proposed.youngId ||
        !draft.eventChoices?.includes(noticeActivityId(proposed.related)))) ||
    proposed.change !== "announcement"
  )
    return;
  const interval = itemInterval(proposed);
  if (kind === "activity" && titleContradictsSchedule(interval, article))
    return;
  // Verify each reading on its own. A timestamp on another poster (or in
  // surrounding prose) cannot lend support to the cited image.
  const confirms = (body: string) =>
    groundedInterval(interval, { ...article, body }, body, kind);
  if (!confirms(evidence)) return;
  const matches = draft.posterReadings?.filter(
    (reading) =>
      reading.imageId === imageId &&
      reading.kind === kind &&
      confirms(reading.when),
  );
  if (matches?.length !== 1) return;
  const { subject, when, place } = matches[0];
  const heading = supportedSubject(subject, proposed, article);
  if (!heading) {
    // A publisher may use a series or a speaker as the headline instead of
    // the talk's full subject. Only allow this fallback for a single slot
    // and require meaningful agreement with the first read.
    const first = compact(proposed.title);
    const candidates = [compact(article.title), compact(subject)];
    const corroborated = Array.from(first).some(
      (_, i) =>
        i + 8 <= first.length &&
        candidates.some((s) => s.includes(first.slice(i, i + 8))),
    );
    if (
      !corroborated ||
      draft.items.filter((i) => i.kind === kind).length !== 1 ||
      draft.posterReadings?.filter((r) => r.kind === kind).length !== 1
    )
      return;
  }
  const locations = proposed.locations.filter((location) => {
    const name = compact(location);
    // Never let e.g. room 105 match room 1050 by prefix.
    return (
      name.length >= 3 &&
      [evidence, place].every((text) => {
        const source = compact(text);
        const index = source.indexOf(name);
        if (index < 0) return false;
        return (
          !(
            /\d$/u.test(name) && /\d/u.test(source.charAt(index + name.length))
          ) && !(/^\d/u.test(name) && /\d/u.test(source.charAt(index - 1)))
        );
      })
    );
  });
  if (!locations.length && (kind === "activity" || !heading)) return;

  // Keep the corroborated fields local to this one item. They are neither
  // article text nor valid sources for another item, summary or highlight.
  const quote = [heading, when, ...locations].filter(Boolean).join("\n");
  const item = {
    ...proposed,
    title: heading ?? article.title.slice(0, 160),
    locations,
    imageId: null,
    evidence: quote,
    audiences: [],
    action: null,
    tags: [],
  };
  // The full transcribed subject is a stable discriminator even when
  // publishers use different headlines for the same bilingual poster.
  return {
    imageId,
    article: { ...article, body: quote },
    item,
    subject: compact(subject).length >= 6 ? compact(subject) : item.title,
  };
}
