import type { Element, Root } from "hast";
import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { unified } from "unified";
import { SKIP, visit } from "unist-util-visit";
import type {
  PublicPublicationDetail,
  PublicPublicationImage,
} from "../server/publication-public-read-service";

function decodeImagePath(href: string) {
  // Markdown percent-encodes non-ASCII path characters before rendering links.
  // Keep ASCII escapes, the authority, query and fragment byte for byte.
  return href.replace(
    /^(https?:\/\/[^/?#]+)(\/[^?#]*)/i,
    (_, authority: string, path: string) =>
      authority +
      path.replace(/(?:%[89a-f][0-9a-f])+/gi, (encoded) => {
        try {
          return decodeURIComponent(encoded);
        } catch {
          return encoded;
        }
      }),
  );
}

/** Apply revision-specific labels and photo links after the shared sanitizer. */
export function annotatePublicationImages(
  tree: Root,
  images: PublicPublicationImage[],
  imageIdForUrl: (url: string) => string,
) {
  const byUrl = new Map(images.map((image) => [image.url, image]));
  const registeredIds = new Set(images.map((image) => image.id));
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
        /^https?:\/\//i.test(parent.properties.href)
      ) {
        const href = parent.properties.href;
        const exactId = imageIdForUrl(href);
        if (exactId === metadata.id) {
          parent.properties.href = metadata.url;
        } else if (!registeredIds.has(exactId)) {
          const decoded = decodeImagePath(href);
          if (decoded !== href && imageIdForUrl(decoded) === metadata.id) {
            parent.properties.href = metadata.url;
          }
        }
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

// The editor uses these paths on both HTTP and HTTPS editions of an article.
const editorIconPaths = [
  "_ueditor/themes/default/images",
  "UEditor/dialogs/attachment/fileTypeImages",
  "editor/dialogs/attachment/fileTypeImages",
  "Public/static/ueditor/dialogs/attachment/fileTypeImages",
].flatMap((directory) =>
  ["doc", "pdf", "xls", "ppt", "txt", "rar", "zip"].map(
    (type) => `${directory}/icon_${type}.gif`,
  ),
);

export function publicationEditorIcons(
  canonicalUrl: string,
  sourcePageUrl: string | null,
  images: PublicPublicationImage[],
  imageIdForUrl: (url: string) => string,
) {
  const hosts = new Set([
    URL.parse(canonicalUrl)?.host,
    URL.parse(sourcePageUrl ?? "")?.host,
  ]);
  const registered = new Map(images.map(({ id, url }) => [id, url]));
  const icons = new Set<string>();
  for (const host of hosts) {
    if (!host) continue;
    for (const path of editorIconPaths) {
      for (const protocol of ["https", "http"]) {
        const source = `${protocol}://${host}/${path}`;
        // Older articles can still contain the editor URL without an image registry.
        icons.add(source);
        if (!registered.size) continue;
        const id = imageIdForUrl(source);
        const icon = registered.get(id);
        if (icon) {
          icons.add(icon);
          registered.delete(id);
        }
      }
    }
  }
  return icons;
}

function formatDownloads(
  tree: Root,
  publication: PublicPublicationDetail,
  icons: Set<string>,
) {
  const files = new Map(
    publication.revision.objects
      .filter((file) => file.kind === "asset")
      .map(({ url, filename }) => [url, filename]),
  );
  const isArchived = (node: Element) =>
    String(node.properties.src).startsWith("/api/publications/images/");
  const isIcon = (
    node: Root["children"][number] | undefined,
  ): node is Element =>
    node?.type === "element" &&
    node.tagName === "img" &&
    icons.has(String(node.properties.src)) &&
    (isArchived(node) || (!node.properties.alt && !node.properties.title));
  const downloadName = (node: Element) => {
    if (node.tagName !== "a" || !node.properties.download) return;
    const name = files.get(String(node.properties.href));
    if (name === node.properties.download) return name;
  };
  let changed = false;
  visit(tree, "element", (link, index, parent) => {
    const name = downloadName(link);
    if (!name || index === undefined || !parent) return;
    const previous = parent.children[index - 1];
    const [label] = link.children;
    if (
      link.children.length === 1 &&
      label?.type === "element" &&
      label.tagName === "img" &&
      !label.properties.alt &&
      !isIcon(label)
    ) {
      // A cover can be the entire download link. Keep it usable even if
      // the image is missing or blocked by the page's image policy.
      link.children.push({ type: "text", value: name });
      link.properties.className = ["publication-cover-download"];
      changed = true;
      return SKIP;
    }
    if (link.children.length === 1 && isIcon(label)) {
      // The icon can point to different bytes from the next filename.
      if (!isArchived(label)) link.children.shift();
      else if (label.properties.alt === name) label.properties.alt = "";
      link.children.push({ type: "text", value: name });
      link.properties.className = ["publication-file"];
      changed = true;
      const next = parent.children[index + 1];
      if (next?.type !== "element") return SKIP;
      const other = downloadName(next);
      if (!other) return SKIP;
      if (parent.children.length === 2)
        link.properties.className.push("publication-file-pair");
      const [text] = next.children;
      if (
        next.children.length === 1 &&
        text?.type === "text" &&
        text.value === name &&
        other.replace(/ \(\d+\)(?=\.[^.]+$)/, "") === name
      )
        text.value = other;
      return SKIP;
    }
    if (
      isIcon(previous) &&
      !previous.properties.alt &&
      label?.type === "text" &&
      label.value.trim()
    ) {
      if (isArchived(previous)) link.children.unshift(previous);
      link.properties.className = ["publication-file"];
      parent.children.splice(index - 1, 1);
      changed = true;
      return [SKIP, index];
    }
  });
  return changed;
}

function tableHeading(cell: Element) {
  const parts = cell.children.flatMap((node) =>
    node.type === "element" && ["strong", "em"].includes(node.tagName)
      ? node.children
      : [node],
  );
  if (!parts.every((node) => node.type === "text")) return "";
  const label = parts
    .map(({ value }) => value)
    .join("")
    .trim()
    .replace(/\s+/g, " ");
  return /^\p{L}[\p{L}\p{M} ]{0,23}$/u.test(label) ? label : "";
}

function linkOpensPage(link: Element) {
  if (typeof link.properties.href !== "string") return false;
  const url = URL.parse(link.properties.href);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return false;
  const name = url.pathname.replace(/\/+$/, "").split("/").pop() ?? "";
  return (
    /^(?:[\w~-]+(?:\.(?:html?|aspx?|jspx?|php|cgi))?)?$/i.test(name) &&
    !/^(?:download|attachment|file)(?:[._-]|$)/i.test(name) &&
    !Array.from(url.searchParams.keys()).some((key) =>
      /^(?:download|attachment|filename|file|image|format|mime)$/i.test(key),
    )
  );
}

function labelTablePageLinks(tree: Root, urls: Set<string>) {
  visit(tree, "element", (table) => {
    if (table.tagName !== "table") return;
    const sections = table.children.filter(
      (node): node is Element =>
        node.type === "element" && ["thead", "tbody"].includes(node.tagName),
    );
    const head = sections.find((section) => section.tagName === "thead");
    const tableRows = (section: Element) =>
      section.children.filter(
        (node): node is Element =>
          node.type === "element" && node.tagName === "tr",
      );
    if (head && (head !== sections[0] || tableRows(head).length !== 1)) return;
    const [first, ...rows] = sections
      .flatMap(tableRows)
      .map((row) =>
        row.children.filter((node): node is Element => node.type === "element"),
      );
    if (
      !first ||
      first.length < 2 ||
      !rows.length ||
      [first, ...rows].some(
        (row) =>
          row.length !== first.length ||
          row.some(
            (cell) =>
              !["td", "th"].includes(cell.tagName) ||
              cell.properties.rowSpan !== undefined ||
              cell.properties.colSpan !== undefined,
          ),
      )
    )
      return;
    const headings = first.map(tableHeading);
    if (headings.includes("") || new Set(headings).size !== headings.length)
      return;
    for (const row of rows) {
      for (const [column, cell] of row.entries()) {
        const [link, other] = cell.children.filter(
          (node) => node.type === "element",
        );
        if (
          cell.tagName !== "td" ||
          !link ||
          other ||
          link.tagName !== "a" ||
          link.children.length !== 1 ||
          link.properties.download !== undefined ||
          link.properties.ariaHidden ||
          link.properties.ariaLabel ||
          link.properties.ariaLabelledBy ||
          link.properties.title ||
          !linkOpensPage(link) ||
          // Legacy first rows use plain data cells. Require text beside the
          // icon as well as a heading so image grids keep their own treatment.
          (!head &&
            !cell.children.some(
              (node) => node.type === "text" && node.value.trim(),
            ))
        )
          continue;
        const [image] = link.children;
        if (
          image.type === "element" &&
          image.tagName === "img" &&
          typeof image.properties.src === "string" &&
          urls.has(image.properties.src) &&
          !image.properties.alt &&
          !image.properties.title &&
          !image.properties.ariaHidden &&
          !image.properties.ariaLabel &&
          !image.properties.ariaLabelledBy
        ) {
          image.properties.alt = headings[column];
        }
      }
    }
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
  publication: PublicPublicationDetail,
  openImage: string,
  imageIdForUrl: (url: string) => string,
) {
  const {
    renderedBodyHtml: html,
    revision: { images },
  } = publication;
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
  const downloads =
    html.includes(" download=") &&
    formatDownloads(
      body,
      publication,
      publicationEditorIcons(
        publication.canonicalUrl,
        publication.revision.sourcePageUrl,
        images,
        imageIdForUrl,
      ),
    );
  const tablePhotos = inlineImageUrls.size > 0 && html.includes("<table");
  if (tablePhotos) {
    labelTablePageLinks(body, inlineImageUrls);
    linkTableImages(body, inlineImageUrls, openImage);
  }
  return {
    cover,
    renderedBodyHtml:
      cover || tablePhotos || downloads ? parser.stringify(body) : html,
    inlineImageUrls: [...inlineImageUrls],
  };
}
