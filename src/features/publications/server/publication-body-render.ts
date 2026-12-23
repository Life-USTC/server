import type { Root } from "hast";
import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { type PluggableList, unified } from "unified";
import { SKIP, visit } from "unist-util-visit";
import {
  annotatePublicationImages,
  publicationEditorIcons,
} from "@/features/publications/lib/publication-image-metadata";
import { remarkInlineExtensions } from "@/lib/components/markdown-preview-inline-plugins";
import { renderEmbeddedMarkdown } from "@/lib/components/markdown-preview-renderer";
import {
  labelStandaloneSourceFile,
  linkPublicationAttachments,
  type PublicationWithAttachments,
  publicationAttachments,
} from "./publication-attachments";
import { publicationTextHash } from "./publication-ingestion-keys";
import {
  fileIconMarkdown,
  remarkPublicationLinks,
  splitFileIconClass,
} from "./publication-markdown-links";
import { remarkPublicationPrices } from "./publication-markdown-prices";
import { remarkPublicationStrong } from "./publication-markdown-strong";
import { remarkPublicationTables } from "./publication-markdown-tables";
import type { PublicPublicationImage } from "./publication-public-read-service";
import { archivedTables, formatPublicationTables } from "./publication-tables";

// Bound retained Markdown and HTML to about 2 MiB of UTF-16 text per isolate.
const maxCharacters = 1024 * 1024;
const renderedBodies = new Map<string, string>();
let characters = 0;
const remarkPlugins: PluggableList = [
  [remarkInlineExtensions, { preservePlusSuffixes: true }],
  remarkPublicationPrices,
  remarkPublicationStrong,
  remarkPublicationTables,
  remarkPublicationLinks,
];

// Older NSRL imports included a WebPlus simpleNews portlet before the
// article. Require the complete dated list and its own "more" icon. A
// heading alone, a partial list or a list in the article is still content.
const nsrlHeading = "### 最新推荐\n\n";
const nsrlMore =
  "\n\n[![](/api/publications/images/" +
  publicationTextHash(
    "https://www.nsrl.ustc.edu.cn/_js/_portletPlugs/simpleNews/css/icon_more_1.gif",
  ) +
  ')](https://www.nsrl.ustc.edu.cn/zxtj/list.htm "显示更多")\n\n';
const nsrlLink =
  /^ {2}\[[^\]\n]+\]\(https:\/\/www\.nsrl\.ustc\.edu\.cn\/\d{4}\/\d{4}\/c19967a\d+\/page\.htm "[^"\n]+"\)$/;

function articleMarkdown(
  publication: PublicationWithAttachments,
  markdown: string,
) {
  if (
    publication.source.id !== "unit-www-nsrl-ustc-edu-cn" ||
    !markdown.startsWith(nsrlHeading) ||
    URL.parse(publication.canonicalUrl)?.hostname !== "www.nsrl.ustc.edu.cn"
  )
    return markdown;
  const end = markdown.slice(0, 4096).indexOf(nsrlMore);
  if (end < 0) return markdown;
  const lines = markdown.slice(nsrlHeading.length, end).split("\n");
  if (lines.length !== 6 * 3) return markdown;
  for (let i = 0; i < lines.length; i += 3) {
    if (
      !/^- \d{4}\.\d{2}\.\d{2}$/.test(lines[i]) ||
      lines[i + 1] !== "" ||
      !nsrlLink.test(lines[i + 2])
    )
      return markdown;
  }
  const body = markdown.slice(end + nsrlMore.length);
  return body.trim() ? body : markdown;
}

/** Only the sanitized markup is shared across revisions. */
function renderPublicationBody(
  publication: PublicationWithAttachments,
  source: string | null,
): string {
  if (!source) return "";
  const markdown = articleMarkdown(publication, source);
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

// Most articles can return the cached HTML without parsing it again.
const standaloneSourceFile =
  /^<p><a href="https?:\/\/[^"]+"[^>]*>(?:附件|视频|音频)<\/a><\/p>$/i;

// Imported schedules sometimes place a run of full-width blanks before a
// speaker or room. A paragraph can exceed the reader width even with
// overflow-wrap: anywhere. A class lets the reader wrap it without editing
// the text or creating one DOM node per blank.
const alignmentGap = /\u3000(?:[ \u00a0]*\u3000){7}/;

function markAlignmentParagraphs(tree: Root) {
  let marked = false;
  visit(tree, "element", (node) => {
    const { className } = node.properties;
    if (
      node.tagName === "figure" ||
      node.tagName === "pre" ||
      node.tagName === "table" ||
      (Array.isArray(className) && className.includes("markdown-directive"))
    )
      return SKIP;
    if (node.tagName !== "p") return;

    // A run in the paragraph's own text is alignment evidence. A run in a
    // link, code or formula does not qualify. Keep explicit verse lines.
    let breaks = 0;
    let gap = false;
    for (const child of node.children) {
      if (child.type === "element" && child.tagName === "br" && ++breaks > 1)
        return SKIP;
      if (child.type === "text" && alignmentGap.test(child.value.trimEnd()))
        gap = true;
    }
    if (gap) {
      node.properties.className = [
        ...(Array.isArray(className) ? className : []),
        "publication-alignment-wrap",
      ];
      marked = true;
    }
    return SKIP;
  });
  return marked;
}

function restoreSplitFileIcons(
  tree: Root,
  publication: PublicationWithAttachments,
  images: PublicPublicationImage[],
  attachments: ReturnType<typeof publicationAttachments>,
) {
  const downloads = new Set(
    attachments.flatMap(({ extension, anchors }) =>
      extension === ".pdf" ? anchors.map(({ anchor }) => anchor) : [],
    ),
  );
  const icons =
    downloads.size && images.length
      ? publicationEditorIcons(
          publication.canonicalUrl,
          publication.revision.sourcePageUrl,
          images,
          publicationTextHash,
        )
      : null;
  let restored = false;
  visit(tree, "element", (node, index, parent) => {
    if (
      node.tagName !== "span" ||
      !Array.isArray(node.properties.className) ||
      !node.properties.className.includes(splitFileIconClass) ||
      index === undefined ||
      !parent
    )
      return;
    const [text] = node.children;
    if (node.children.length !== 1 || text?.type !== "text") return;
    const src = fileIconMarkdown.exec(text.value)?.[1];
    const next = parent.children[index + 1];
    if (
      src &&
      icons?.has(src) &&
      next?.type === "element" &&
      downloads.has(next)
    ) {
      parent.children[index] = {
        type: "element",
        tagName: "img",
        properties: { src, alt: "", loading: "lazy", decoding: "async" },
        children: [],
      };
      restored = true;
    } else {
      parent.children[index] = text;
    }
  });
  return restored;
}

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
  const tree = fragments.parse(renderPublicationBody(publication, markdown));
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
  const html = renderPublicationBody(publication, markdown);
  const tables = html.includes("<table");
  const annotateImages =
    images.length > 0 &&
    html.includes("<img") &&
    (html.includes("<a ") ||
      images.some(
        ({ altText, title, caption }) => altText || title || caption,
      ));
  const assets = publication.objects.some(({ kind }) => kind === "asset");
  const splitIcons = html.includes(`class="${splitFileIconClass}"`);
  const alignment = alignmentGap.test(html);
  const decorate = tables || annotateImages || assets || splitIcons;
  if (!decorate && !alignment) {
    if (standaloneSourceFile.test(html)) {
      const tree = fragments.parse(html);
      if (labelStandaloneSourceFile(publication, tree))
        return {
          html: fragments.stringify(tree),
          objects: publication.objects,
        };
    }
    return { html, objects: publication.objects };
  }
  const tree = fragments.parse(html);
  const markedAlignment = alignment && markAlignmentParagraphs(tree);
  if (!decorate)
    return {
      html: markedAlignment ? fragments.stringify(tree) : html,
      objects: publication.objects,
    };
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
  linkPublicationAttachments(attachments);
  const restoredIcons =
    splitIcons && restoreSplitFileIcons(tree, publication, images, attachments);
  if (annotateImages || restoredIcons)
    annotatePublicationImages(tree, images, publicationTextHash);
  let index = 0;
  const objects = publication.objects.map((object) => {
    if (object.kind !== "asset") return object;
    const { asset, filename, url } = attachments[index++];
    return { ...asset, filename, url };
  });
  return { html: fragments.stringify(tree), objects };
}
