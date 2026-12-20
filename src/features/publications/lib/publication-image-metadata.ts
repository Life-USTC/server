import type { Element, Root } from "hast";
import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { unified } from "unified";
import { SKIP, visit } from "unist-util-visit";
import type { PublicPublicationImage } from "../server/publication-public-read-service";

/** Apply revision-specific labels and photo links after the shared sanitizer. */
export function annotatePublicationImages(
  tree: Root,
  images: PublicPublicationImage[],
  imageIdForUrl: (url: string) => string,
) {
  const byUrl = new Map(images.map((image) => [image.url, image]));
  visit(tree, "element", (node: Element, index, parent) => {
    if (node.tagName === "img") {
      const metadata = byUrl.get(String(node.properties.src ?? ""));
      if (!metadata) return;
      // Only a link to this exact photograph can be opened from the archive.
      // A different rendition or a link with its own label can mean something else.
      if (
        parent?.type === "element" &&
        parent.tagName === "a" &&
        parent.children.length === 1 &&
        typeof parent.properties.href === "string" &&
        /^https?:\/\//i.test(parent.properties.href) &&
        imageIdForUrl(parent.properties.href) === metadata.id
      ) {
        parent.properties.href = metadata.url;
      }
      if (metadata.altText) node.properties.alt = metadata.altText;
      if (metadata.title) node.properties.title = metadata.title;
    }
    if (node.tagName !== "p") return;
    const content = node.children.filter(
      (child) => child.type !== "text" || child.value.trim() !== "",
    );
    if (
      content.length !== 1 ||
      content[0].type !== "element" ||
      content[0].tagName !== "img"
    )
      return;
    const metadata = byUrl.get(String(content[0].properties.src ?? ""));
    if (!metadata?.caption) return;
    const next = parent?.children
      .slice((index ?? 0) + 1)
      .find((child) => child.type !== "text" || child.value.trim() !== "");
    if (next?.type === "element") {
      let nextText = "";
      visit(next, "text", (text) => {
        nextText += text.value;
      });
      if (nextText.trim() === metadata.caption.trim()) return;
    }
    node.tagName = "figure";
    node.children.push({
      type: "element",
      tagName: "figcaption",
      properties: {},
      children: [{ type: "text", value: metadata.caption }],
    });
  });
}

/** Keep the existing action on a linked rendition and offer the archived image separately. */
function linkTableImages(tree: Root, urls: Set<string>, openImage: string) {
  let count = 0;
  visit(tree, "element", (cell) => {
    if (cell.tagName !== "td" && cell.tagName !== "th") return;
    const text = cell.children
      .filter((child) => child.type === "text")
      .map((child) => child.value)
      .join(" ")
      .trim();
    // A data cell may contain a full paragraph alongside several images.
    const caption = text.length <= 160 ? text : "";
    visit(cell, "element", (node, index, parent) => {
      if (node.tagName === "table") return SKIP;
      if (!parent || index === undefined) return;
      const linked = node.tagName === "a";
      const photo = linked ? node.children[0] : node;
      if (
        linked &&
        (node.children.length !== 1 ||
          node.properties.download !== undefined ||
          !/^https?:\/\/[^?#]+\.(?:png|jpe?g|gif|webp|avif|bmp)(?:[?#]|$)/i.test(
            String(node.properties.href),
          ))
      )
        return SKIP;
      if (photo?.type !== "element" || photo.tagName !== "img")
        return linked ? SKIP : undefined;
      const src = photo.properties.src;
      if (typeof src !== "string" || !urls.has(src)) return SKIP;
      count++;
      const label =
        photo.properties.alt || photo.properties.title || caption || count;
      if (
        linked &&
        !node.properties.ariaLabel &&
        !photo.properties.alt &&
        caption
      )
        node.properties.ariaLabel = caption;
      const action: Element = {
        type: "element",
        tagName: "a",
        properties: {
          href: src,
          target: "_blank",
          rel: ["noopener", "noreferrer"],
          className: ["publication-zoom"],
          ariaLabel: `${openImage} · ${label}`,
          title: openImage,
        },
        children: linked ? [] : [photo],
      };
      parent.children[index] = linked
        ? {
            type: "element",
            tagName: "span",
            properties: { className: ["publication-rendition"] },
            children: [node, action],
          }
        : action;
      return SKIP;
    });
  });
}

/** Move a standalone opening photograph to the header and keep track of registered inline images. */
export function publicationPoster(
  html: string,
  images: readonly Pick<PublicPublicationImage, "url">[],
  openImage: string,
) {
  if (!/<(?:img|image)(?:[\s/>]|$)/i.test(html))
    return { cover: null, renderedBodyHtml: html, inlineImageUrls: [] };
  const parser = unified()
    .use(rehypeParse, { fragment: true })
    .use(rehypeStringify);
  const body = parser.parse(html);
  const index = body.children.findIndex(
    (node) => node.type !== "text" || node.value.trim(),
  );
  const lead = body.children[index];
  let cover: string | null = null;
  if (
    lead?.type === "element" &&
    lead.tagName === "p" &&
    lead.children.length === 1
  ) {
    const image = lead.children[0];
    if (
      image.type === "element" &&
      image.tagName === "img" &&
      typeof image.properties.src === "string" &&
      /^\/api\/publications\/images\/[\w-]+$/.test(image.properties.src)
    ) {
      body.children.splice(index, 1);
      cover = image.properties.src;
    }
  }
  const inlineImageUrls = new Set<string>();
  if (images.length > 0) {
    const registered = new Set(images.map(({ url }) => url));
    visit(body, "element", (node) => {
      const { src } = node.properties;
      if (
        node.tagName === "img" &&
        typeof src === "string" &&
        registered.has(src)
      ) {
        inlineImageUrls.add(src);
      }
    });
  }
  const tablePhotos = inlineImageUrls.size > 0 && html.includes("<table");
  if (tablePhotos) linkTableImages(body, inlineImageUrls, openImage);
  return {
    cover,
    renderedBodyHtml: cover || tablePhotos ? parser.stringify(body) : html,
    inlineImageUrls: [...inlineImageUrls],
  };
}
