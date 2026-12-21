import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";
import { publicationExtension } from "./publication-download";
import type {
  PublicPublicationListItem,
  PublicPublicationObject,
} from "./publication-public-read-service";

export type PublicationWithAttachments = PublicPublicationListItem & {
  attachmentAliases: unknown;
};

// Markdown percent-encodes non-ASCII paths while the manifest may use Unicode.
// Match the crawler's default-port HTTP upgrade on campus hosts only.
function documentUrl(value: string, base: string) {
  if (!value || value.startsWith("#") || value.length > 8192) return;
  const url = URL.parse(value, base);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return;
  if (
    url.protocol === "http:" &&
    !url.port &&
    /(?:^|\.)ustc\.edu\.cn$/i.test(url.hostname)
  )
    url.protocol = "https:";
  url.hash = "";
  return url.href.replace(/%[0-9a-f]{2}/gi, (code) => code.toUpperCase());
}

function sourceName(url: string | null) {
  if (!url) return;
  const name = URL.parse(url)?.pathname.split("/").pop();
  if (!name) return;
  try {
    return decodeURIComponent(name);
  } catch {
    return;
  }
}

const opaque =
  /[a-f\d]{12,}|^(?:[a-f\d_-]{16,}|[a-z]?\d[\d_().（） -]*|(?:附件|文件)[\d .:：_-]*(?:下载[:：]?)?|(?:点击|立即)?(?:下载|查看)(?:附件|文件)?|download(?:file)?|click here)$/i;
const suffix =
  /(?:\.(?:pdf|docx?|xlsx?|pptx?|wps|rtf|txt|csv|zip|rar|jpe?g|png|webp|gif|mp[34]))+$/i;

// Only the stem comes from text. Never accept a path, a control character
// (including bidi overrides) or a caller-supplied extension in a download.
function readableStem(value: unknown) {
  if (typeof value !== "string" || value.length > 2048 || !value.trim()) return;
  if (/^\s*(?:https?|ftp):|[\p{Cc}\p{Cf}]/iu.test(value)) return;
  const stem = value
    .normalize("NFC")
    .trim()
    .replace(/^附件\s*[:：]\s*/, "")
    .replace(/[\s;；。]+$/, "")
    .replace(suffix, "")
    .replace(/[<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  if (
    !stem ||
    opaque.test(stem) ||
    /\.(?:exe|cmd|bat|msi|com|scr|js|vbs|html?|svg|lnk|url|sh|app|jar|php|aspx?|jsp|bin)$/i.test(
      stem,
    ) ||
    /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)
  )
    return;
  return Array.from(stem).slice(0, 60).join("").trimEnd();
}

function linkLabel(link: Element) {
  let text = "";
  visit(link, "text", (node) => {
    text += node.value;
  });
  // Some migrated notices display the upload path as their only caption.
  return text.trim().replace(/^\/userfiles\/files\/(?=[^/\\]+$)/, "");
}

// Campus editors use numbered placeholders and pinyin initials for uploads.
// Only prefer a caption when the links agree on a descriptive Chinese title.
function sourceLabel(original: string | undefined, anchors: Element[]) {
  if (!original || !suffix.test(original)) return;
  const stem = original.replace(suffix, "");
  if (
    !/^(?:fujian|wechatimg)\d+$/i.test(stem) &&
    !/^(?:\d{4})?[bcdfghjklmnpqrstvwxyz]{2,12}$/.test(stem)
  )
    return original;
  const labels = new Set(anchors.map(linkLabel).filter(Boolean));
  const [label] = labels;
  if (
    labels.size !== 1 ||
    label.length > 2048 ||
    !/\p{Script=Han}{4}/u.test(label)
  )
    return original;
  const caption = label.replace(/^《([^《》]+)》$/, "$1");
  return readableStem(caption) ? caption : original;
}

export function publicationAttachments(
  publication: PublicationWithAttachments,
  tree: Root,
) {
  const { id, canonicalUrl, revision, objects, attachmentAliases } =
    publication;
  const base = revision.sourcePageUrl ?? canonicalUrl;
  const assets = objects.filter((object) => object.kind === "asset");
  const byUrl = new Map<string, PublicPublicationObject | null>();
  function register(url: string, asset: PublicPublicationObject) {
    const key = documentUrl(url, base);
    if (!key) return;
    const existing = byUrl.get(key);
    byUrl.set(key, existing === undefined || existing === asset ? asset : null);
  }
  for (const asset of assets) {
    if (asset.sourceUrl) register(asset.sourceUrl, asset);
  }
  // The crawler emits alternate origins only after verifying identical bytes.
  // They can select a visible file on this revision, never add one.
  if (
    attachmentAliases &&
    typeof attachmentAliases === "object" &&
    !Array.isArray(attachmentAliases)
  ) {
    const byDigest = new Map(assets.map((asset) => [asset.sha256, asset]));
    for (const [url, digest] of Object.entries(attachmentAliases)) {
      const asset = typeof digest === "string" && byDigest.get(digest);
      if (asset && /^https?:\/\//i.test(url)) register(url, asset);
    }
  }
  const links = new Map<string, Element[]>();
  if (byUrl.size)
    visit(tree, "element", (node) => {
      if (node.tagName !== "a" || typeof node.properties.href !== "string")
        return;
      const key = documentUrl(node.properties.href, base);
      const asset = key && byUrl.get(key);
      if (!asset) return;
      const group = links.get(asset.sha256) ?? [];
      group.push(node);
      links.set(asset.sha256, group);
    });

  // Early crawls had no sort order and stored the content hash as filename.
  // Follow the reading order for those documents, then append unlinked files.
  if (assets.every(({ sortOrder }) => sortOrder === null)) {
    const order = new Map(
      Array.from(links.keys(), (hash, index) => [hash, index]),
    );
    assets.sort(
      (a, b) =>
        (order.get(a.sha256) ?? links.size) -
        (order.get(b.sha256) ?? links.size),
    );
  }

  // A direct download can precede the detail reader's Office probes. Assign
  // duplicate numbers independently of the provisional file extensions.
  const usedStems = new Set<string>();
  // Some campus editors insert zero-width spaces as line-break hints.
  // Apply the usual safety checks to the joined title, including bidi checks.
  const title = readableStem(revision.title.replaceAll("\u200b", ""));
  return assets.map((asset, index) => {
    const anchors = links.get(asset.sha256) ?? [];
    const extension = publicationExtension(asset) || ".bin";
    // The crawler labels a player without a caption “视频”. Keep that text
    // in the article and let the article title name the recording.
    const video =
      asset.contentType.startsWith("video/") || extension === ".mp4";
    const names = anchors
      .flatMap((anchor) => [anchor.properties.title, linkLabel(anchor)])
      .filter((name) => !video || name !== "视频");
    const label =
      [
        asset.filename,
        ...names.filter(
          (name) =>
            typeof name === "string" &&
            name.length <= 2048 &&
            suffix.test(name),
        ),
        asset.altText,
        sourceLabel(sourceName(asset.sourceUrl), anchors),
        ...names,
      ]
        .map(readableStem)
        .find(Boolean) ??
      `${title ?? "Attachment"}${assets.length > 1 ? ` - ${index + 1}` : ""}`;
    let stem = label;
    for (let number = 2; usedStems.has(stem.toLowerCase()); number++)
      stem = `${label} (${number})`;
    usedStems.add(stem.toLowerCase());
    const filename = stem + extension;
    const url = `${asset.url}?publication=${encodeURIComponent(id)}`;
    return { asset, anchors, stem, filename, url };
  });
}

export function linkPublicationAttachment(
  anchor: Element,
  filename: string,
  url: string,
) {
  const [label] = anchor.children;
  if (anchor.children.length === 1 && label?.type === "text") {
    const text = label.value.trim();
    // Keep descriptive prose and images. Some legacy links show only the
    // URL or an autogenerated filename in the paragraph itself.
    if (
      /^https?:\/\/\S+$/i.test(text) ||
      text === `/userfiles/files/${filename}` ||
      (/\.wps$/i.test(text) && text.replace(/\.wps$/i, ".doc") === filename) ||
      (text.length <= 2048 && suffix.test(text) && !readableStem(text))
    )
      label.value = filename;
  }
  anchor.properties.href = url;
  anchor.properties.download = filename;
  delete anchor.properties.target;
  delete anchor.properties.rel;
}
