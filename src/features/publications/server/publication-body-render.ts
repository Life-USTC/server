import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { unified } from "unified";
import { annotatePublicationImages } from "@/features/publications/lib/publication-image-metadata";
import { renderEmbeddedMarkdown } from "@/lib/components/markdown-preview-renderer";
import {
  linkPublicationAttachment,
  type PublicationWithAttachments,
  publicationAttachments,
} from "./publication-attachments";
import { publicationTextHash } from "./publication-ingestion-keys";
import { remarkPublicationTables } from "./publication-markdown-tables";
import type { PublicPublicationImage } from "./publication-public-read-service";
import { archivedTables, formatPublicationTables } from "./publication-tables";

// Bound retained Markdown and HTML to about 2 MiB of UTF-16 text per isolate.
const maxCharacters = 1024 * 1024;
const renderedBodies = new Map<string, string>();
let characters = 0;
const remarkPlugins = [remarkPublicationTables];

/** Only the sanitized markup is shared across revisions. */
function renderPublicationBody(markdown: string): string {
  const cached = renderedBodies.get(markdown);
  if (cached !== undefined) {
    renderedBodies.delete(markdown);
    renderedBodies.set(markdown, cached);
    return cached;
  }

  const html = renderEmbeddedMarkdown(markdown, { remarkPlugins });
  const size = markdown.length + html.length;
  if (!html || size > maxCharacters) return html;

  for (const [body, rendered] of renderedBodies) {
    if (characters + size <= maxCharacters && renderedBodies.size < 128) break;
    renderedBodies.delete(body);
    characters -= body.length + rendered.length;
  }
  renderedBodies.set(markdown, html);
  characters += size;
  return html;
}

const fragments = unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeStringify);

// A file list can contain almost 200 entries. Reuse the stems from the article
// without caching authorization, the HAST, or any archived HTML. The immutable
// revision and the set of currently visible objects must both match.
const downloadNames = new Map<string, Map<string, string>>();
function namesKey(publication: PublicationWithAttachments) {
  return [
    publication.revision.id,
    ...publication.objects.map((file) => file.sha256),
  ].join(":");
}

function rememberNames(
  publication: PublicationWithAttachments,
  attachments: ReturnType<typeof publicationAttachments>,
) {
  const key = namesKey(publication);
  downloadNames.delete(key);
  if (downloadNames.size >= 16)
    downloadNames.delete(downloadNames.keys().next().value as string);
  downloadNames.set(
    key,
    new Map(attachments.map(({ asset, stem }) => [asset.sha256, stem])),
  );
}

export async function publicationDownloadStem(
  publication: PublicationWithAttachments,
  sha256: string,
  readMarkdown: () => Promise<string | null>,
) {
  const cached = downloadNames.get(namesKey(publication))?.get(sha256);
  if (cached) return cached;
  const markdown = await readMarkdown();
  const tree = fragments.parse(markdown ? renderPublicationBody(markdown) : "");
  const attachments = publicationAttachments(publication, tree);
  if (markdown) rememberNames(publication, attachments);
  return attachments.find((item) => item.asset.sha256 === sha256)?.stem;
}

export async function presentPublicationBody(
  publication: PublicationWithAttachments,
  markdown: string | null,
  images: PublicPublicationImage[],
  readTableSource: () => Promise<string | null>,
) {
  const html = markdown ? renderPublicationBody(markdown) : "";
  const tables = html.includes("<table");
  const annotateImages =
    images.length > 0 &&
    html.includes("<img") &&
    (html.includes("<a ") ||
      images.some(
        ({ altText, title, caption }) => altText || title || caption,
      ));
  const assets = publication.objects.some(({ kind }) => kind === "asset");
  if (!tables && !annotateImages && !assets)
    return { html, objects: publication.objects };
  const tree = fragments.parse(html);
  if (tables) {
    // Only a padded table can have missing spans. The archived HTML is
    // optional and a missing copy must never prevent reading Markdown.
    const originals = /<t[hd](?: [^>]*)?><\/t[hd]>/.test(html)
      ? await readTableSource()
          .then((source) =>
            source && /(?:row|col)span\s*=/i.test(source)
              ? archivedTables(fragments.parse(source))
              : [],
          )
          .catch(() => [])
      : [];
    formatPublicationTables(tree, originals);
  }
  const attachments = publicationAttachments(publication, tree);
  if (markdown && attachments.length) rememberNames(publication, attachments);
  for (const { anchors, filename, url } of attachments) {
    for (const anchor of anchors)
      linkPublicationAttachment(anchor, filename, url);
  }
  if (annotateImages)
    annotatePublicationImages(tree, images, publicationTextHash);
  let index = 0;
  const objects = publication.objects.map((object) => {
    if (object.kind !== "asset") return object;
    const { asset, filename, url } = attachments[index++];
    return { ...asset, filename, url };
  });
  return { html: fragments.stringify(tree), objects };
}
