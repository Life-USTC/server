import type { PublicPublicationDetail } from "./publication-public-read-service";
import { siteDescriptions } from "./publication-site-descriptions";

const LIST_URL_MAX = 48;
const MEDIA_LEAD_MAX = 8192;
const mediaLead = /^\s*\[(音频|视频)\]\([^\r\n]+\)[ \t]*\r?\n[ \t]*\r?\n/u;
// Match the standalone download produced by the publication renderer.
const mediaDownload =
  /^\s*<p><a href="([^"]+)"(?: title="[^"]*")? download="[^"]+">(音频|视频)<\/a><\/p>/u;

function compact(value: string) {
  return value.replace(/\s+/gu, "").replace(/[。.!！?？:：]+$/u, "");
}

function articleDescription(
  sourceId: string,
  title: string,
  summary: string | null,
) {
  const text = summary?.trim() ?? "";
  if (!text || /^https?:\/\/\S+$/iu.test(text)) return "";
  if (siteDescriptions.get(sourceId)?.includes(text.replace(/\s+/gu, " ")))
    return "";
  const normalized = compact(text);
  return normalized && normalized !== compact(title) ? text : "";
}

export function publicationListSummary(
  sourceId: string,
  title: string,
  summary: string | null,
) {
  return articleDescription(sourceId, title, summary).replace(
    /https?:\/\/\S+/giu,
    (url) =>
      url.length > LIST_URL_MAX ? `${url.slice(0, LIST_URL_MAX - 1)}…` : url,
  );
}

// Stop at the first difference. Normalizing a long article just to compare
// its opening line would allocate another copy of the entire Markdown body.
function repeatsLead(body: string, summary: string, start = 0) {
  const lead = compact(summary);
  let offset = 0;
  for (let i = start; i < body.length; i++) {
    const char = body.charAt(i);
    if (/\s/u.test(char)) continue;
    if (char !== lead.charAt(offset)) return false;
    offset++;
    if (offset === lead.length) return true;
  }
  return false;
}

function repeatsLeadAfterMedia(
  body: string,
  html: string,
  objects: PublicPublicationDetail["revision"]["objects"],
  summary: string,
) {
  const opening = mediaLead.exec(body.slice(0, MEDIA_LEAD_MAX));
  if (!opening) return false;
  const download = mediaDownload.exec(html.slice(0, MEDIA_LEAD_MAX));
  if (!download || download[2] !== opening[1]) return false;
  const mediaType = opening[1] === "音频" ? "audio/" : "video/";
  return (
    objects.some(
      (object) =>
        object.kind === "asset" &&
        object.url === download[1] &&
        object.contentType.startsWith(mediaType),
    ) && repeatsLead(body, summary, opening[0].length)
  );
}

export function publicationDetailSummary({
  source,
  revision,
  renderedBodyHtml,
}: PublicPublicationDetail) {
  const { title, bodyMarkdown, category } = revision;
  const description = articleDescription(source.id, title, revision.summary);
  // A lead already visible in the body is still useful in link previews.
  const repeatedLead =
    description &&
    bodyMarkdown &&
    (repeatsLead(bodyMarkdown, description) ||
      repeatsLeadAfterMedia(
        bodyMarkdown,
        renderedBodyHtml,
        revision.objects,
        description,
      ));
  // A generated excerpt sometimes concatenates the filenames with no
  // separators and truncates the second one. Keep the actual list instead.
  const excerpt = compact(description)
    .replace(/^附件[:：]/, "")
    .replace(/…$/, "");
  const repeatedFiles =
    excerpt &&
    revision.objects
      .filter((file) => file.kind === "asset" && file.filename)
      .map((file) => compact(file.filename ?? ""))
      .some(
        (name, index, names) =>
          name === excerpt ||
          (excerpt.startsWith(name) &&
            names.slice(index).join("").startsWith(excerpt)),
      );
  return {
    description,
    summary: repeatedLead || repeatedFiles ? "" : description,
    category: category?.trim() === title.trim() ? null : category,
  };
}
