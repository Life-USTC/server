import type { Element, Root, Text } from "hast";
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
const wordFileExtension = /^\.(?:docx?|rtf|wps)$/i;
const legacyUploadPath = /^\/userfiles\/files\/([^/\\]+)$/;
const uploadPlaceholder = /^(?:fujian|wechatimg)\d+$/i;
const pinyinInitials = /^(?:\d{4})?[bcdfghjklmnpqrstvwxyz]{2,12}$/;
const codedUploads = [
  /^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[a-z](?:\d{1,3}[a-z]{0,3})?(?:[-_]\d{1,3})?$/,
  /^(?:19|20)\d{6}[a-z]{2,6}\d{1,2}[a-z]{1,3}$/i,
  /^(?:19|20)\d{2}[a-z]{1,6}\d{1,3}[a-z]{0,5}(?:[-_]\d{1,3})?$/,
  /^20\d{2}[A-Z]{2,8}-[A-Z]{2,8}f\d{1,3}$/,
  /^(?:19|20)\d{6}[a-z]{4,12}-[bcdfghjklmnpqrstvwxyz]{2,4}$/i,
  /^[bcdfghjklmnpqrstvwxyz]{2,4}\d{1,3}[bcdfghjklmnpqrstvwxyz]{2,4}$/i,
  /^(?=[a-z]{6,13}$)(?=[a-z]*[jqxz])[bcdfghjklmnpqrstvwxyz]{2,6}i[bcdfghjklmnpqrstvwxyz]{2,6}$/i,
  /^[bcdfghjklmnpqrstvwxyz]{3,12}(?:19|20)\d{2}[bcdfghjklmnpqrstvwxyz]{0,4}$/,
];
function codedUploadName(value: string | null | undefined) {
  if (!value || !suffix.test(value)) return;
  const stem = value.replace(suffix, "");
  return codedUploads.some((pattern) => pattern.test(stem)) ? stem : undefined;
}
// The date alone is insufficient evidence. Require a document title with a
// subject, including for headings followed by a parenthesized edition.
const documentType =
  /(?:(?:申请|报名|推荐|情况)?表|名单|清单|列表|成绩单|方案|计划|安排|说明|简章|介绍|承诺书|告知书|模板|方法|指南|手册|规范|细则|通知|信息卡|结果|联系方式|函)(?:（[^（）]{1,16}）)?$/u;

// Only the stem comes from text. Never accept a path, a control character
// (including bidi overrides) or a caller-supplied extension in a download.
function sanitizedStem(value: unknown) {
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
  return stem;
}

function readableStem(value: unknown) {
  const stem = sanitizedStem(value);
  return stem && Array.from(stem).slice(0, 60).join("").trimEnd();
}

function descriptiveStem(stem: string | undefined): stem is string {
  return (
    stem !== undefined &&
    !uploadPlaceholder.test(stem) &&
    !pinyinInitials.test(stem)
  );
}

const downloadTitleBytes = 180;
const filenameEncoder = new TextEncoder();

function publicationTitleStem(title: string, maxBytes?: number) {
  // Some campus editors insert zero-width spaces as line-break hints.
  const label = title.replaceAll("\u200b", "");
  if (maxBytes === undefined) return readableStem(label);

  const stem = sanitizedStem(label);
  if (!stem) return;
  const { read } = filenameEncoder.encodeInto(stem, new Uint8Array(maxBytes));
  if (read === stem.length) return stem;

  const prefix = stem.slice(0, read);
  const lastSpace = prefix.lastIndexOf(" ");
  const partialWord =
    /[\p{Script=Latin}\p{N}\p{M}]$/u.test(prefix) &&
    /^[\p{Script=Latin}\p{N}\p{M}]/u.test(stem.slice(read));
  // Shortening can reveal a previously hidden unsafe suffix or device name.
  return sanitizedStem(
    partialWord && lastSpace > 0 ? prefix.slice(0, lastSpace) : prefix,
  );
}

const sourceFileTypes = new Map([
  ["附件", "PDF"],
  ["视频", "MP4"],
  ["音频", "MP3"],
]);

function standaloneSourceFile(
  publication: PublicationWithAttachments,
  tree: Root,
) {
  const { canonicalUrl, revision } = publication;
  const [paragraph] = tree.children;
  if (
    tree.children.length !== 1 ||
    paragraph?.type !== "element" ||
    paragraph.tagName !== "p" ||
    paragraph.children.length !== 1
  )
    return;
  const [link] = paragraph.children;
  if (
    link?.type !== "element" ||
    link.tagName !== "a" ||
    link.children.length !== 1 ||
    typeof link.properties.href !== "string" ||
    link.properties.download !== undefined
  )
    return;
  const [label] = link.children;
  if (label?.type !== "text") return;
  const type = sourceFileTypes.get(label.value);
  if (!type) return;

  const target = URL.parse(link.properties.href);
  const source = URL.parse(revision.sourcePageUrl ?? canonicalUrl);
  if (
    !target ||
    !["http:", "https:"].includes(target.protocol) ||
    target.username ||
    target.password ||
    target.port ||
    !target.pathname.toLowerCase().endsWith(`.${type.toLowerCase()}`)
  )
    return;
  if (target.origin !== source?.origin) {
    // Historical source pages can predate their canonical HTTPS URL.
    const canonical = URL.parse(canonicalUrl);
    if (
      source?.protocol !== "http:" ||
      source.port ||
      source.username ||
      source.password ||
      target.protocol !== "https:" ||
      target.hostname !== source.hostname ||
      canonical?.origin !== target.origin ||
      canonical.username ||
      canonical.password
    )
      return;
  }
  return { link, label, type };
}

export function labelStandaloneSourceFile(
  publication: PublicationWithAttachments,
  tree: Root,
) {
  const { attachmentAliases, revision } = publication;
  if (
    attachmentAliases &&
    typeof attachmentAliases === "object" &&
    Object.keys(attachmentAliases).length
  )
    return false;
  const file = standaloneSourceFile(publication, tree);
  if (!file) return false;
  const title = publicationTitleStem(revision.title);
  if (!title || sourceFileTypes.has(title)) return false;
  file.label.value = `${title}（原站 ${file.type}）`;
  return true;
}

function linkLabel(link: Element) {
  let text = "";
  visit(link, "text", (node) => {
    text += node.value;
  });
  // Some migrated notices display the upload path as their only caption.
  const label = text.trim();
  return legacyUploadPath.exec(label)?.[1] ?? label;
}

function documentCaption(label: string) {
  if (label.length > 60 || /[\p{Cc}\p{Cf}]/u.test(label)) return;
  const name = label
    .replace(
      /^(?:附件\s*\d{1,2}\s*[:：]|\d{1,2}[.、](?=\s*\p{Script=Han}))\s*/u,
      "",
    )
    .replace(/^(?:《([^《》]+)》|“([^“”]+)”)(?=（[^（）]+）$|$)/u, "$1$2")
    .trim();
  // Ignore paired punctuation when testing the title, but preserve it in
  // names such as “十二五”规划教材推荐表 and “3+2”联合培养项目申请表.
  const title = name
    .replace(/《([^《》]+)》/gu, "$1")
    .replace(/“([^“”]+)”/gu, "$1");
  const core = documentType.test(title)
    ? title
    : title.replace(/[-—_]\p{Script=Han}{1,8}$/u, "");
  const subject = core.replace(documentType, "");
  if (
    subject === core ||
    (subject.match(/\p{Script=Han}/gu)?.length ?? 0) < 3 ||
    /^(?:(?:本|该)(?:项目|活动|表)|相关|有关|附件|点击|查看|下载|详见|填写|提交|上传)/u.test(
      subject,
    ) ||
    /^(?:中英文|中文|英文)(?:版|版本)?$/u.test(subject) ||
    /[<>:"/\\|?*《》“”。，；！？;!]|(?<!申)请|点击|详见|下载|查看|参见|见附件|须填写|需提交/u.test(
      title,
    )
  )
    return;
  return readableStem(name);
}

// Campus editors use numbered placeholders and pinyin initials for uploads.
// Only prefer a caption when the links agree on a descriptive Chinese title.
function sourceLabel(
  original: string | undefined,
  labels: string[],
  documentTitle: string | undefined,
) {
  if (!original || !suffix.test(original)) return;
  const stem = original.replace(suffix, "");
  if (codedUploadName(original)) return documentTitle ?? original;
  if (!uploadPlaceholder.test(stem) && !pinyinInitials.test(stem))
    return original;
  const distinctLabels = new Set(labels.filter(Boolean));
  const [label] = distinctLabels;
  if (
    distinctLabels.size !== 1 ||
    label.length > 2048 ||
    !/\p{Script=Han}{4}/u.test(label)
  )
    return original;
  const caption = label.replace(/^《([^《》]+)》$/, "$1");
  return readableStem(caption) ? caption : original;
}

type ArchiveLabel = { text: Text; extension: ".rar" | ".zip" };

function standaloneArchiveLabel(
  paragraph: Element,
  anchor: Element,
): ArchiveLabel | undefined {
  const [prefix, icon, link] = paragraph.children;
  const [label] = anchor.children;
  if (prefix?.type !== "text" || anchor.children.length !== 1) return;
  if (
    paragraph.children.length === 2 &&
    prefix.value === "附件：" &&
    icon === anchor &&
    label?.type === "text" &&
    label.value === "Attachment.rar" &&
    anchor.properties.title === label.value
  )
    return { text: label, extension: ".rar" };
  if (
    paragraph.children.length !== 3 ||
    prefix.value !== "附件下载：" ||
    link !== anchor ||
    anchor.properties.title !== undefined ||
    icon?.type !== "element" ||
    icon.tagName !== "strong" ||
    icon.children.length !== 1 ||
    label?.type !== "element" ||
    label.tagName !== "strong" ||
    label.children.length !== 1
  )
    return;
  const [image] = icon.children;
  const [text] = label.children;
  if (
    image?.type === "element" &&
    image.tagName === "img" &&
    image.properties.alt === "" &&
    typeof image.properties.src === "string" &&
    /^\/api\/publications\/images\/[a-f0-9]{64}$/.test(image.properties.src) &&
    text?.type === "text" &&
    text.value === "附件.zip"
  )
    return { text, extension: ".zip" };
}

type AttachmentLink = {
  anchor: Element;
  label: string;
  caption: string | undefined;
  placeholderOrder: number | undefined;
  standalonePdf: boolean;
  archiveLabel?: ArchiveLabel;
};

const wechatVideoTimestamp =
  /^视频[:：] (微信视频20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])_(?:[01]\d|2[0-3])[0-5]\d[0-5]\d_\d{3})\.mp4$/;

function wechatVideoPlaceholder(anchors: AttachmentLink[], stem: string) {
  const caption = anchors.find(({ label }) => label !== "视频")?.label;
  const generated = caption && wechatVideoTimestamp.exec(caption)?.[1];
  if (
    !generated ||
    (stem !== generated && stem !== `视频 ${generated}`) ||
    !anchors.every(({ anchor }) => {
      const [text] = anchor.children;
      return (
        anchor.children.length === 1 &&
        anchor.properties.title === undefined &&
        text?.type === "text" &&
        (text.value === caption || text.value === "视频")
      );
    })
  )
    return;
  return caption;
}

const romanizedAnnualReport = /^[a-z]+((?:19|20)\d{2})nian[a-z]+nianbao\.pdf$/i;
const annualReportTitle =
  /^\p{Script=Han}{2,}((?:19|20)\d{2})年\p{Script=Han}{2,}年报(?:（\p{Script=Han}{1,10}版）)?$/u;

function annualReportCaption(
  asset: PublicPublicationObject,
  original: string | undefined,
  anchors: AttachmentLink[],
) {
  const label = anchors[0]?.label;
  if (
    asset.contentType !== "application/pdf" ||
    (asset.filename && asset.filename !== `${asset.sha256}.pdf`) ||
    !original ||
    !label ||
    label.length > 60
  )
    return;

  const year = romanizedAnnualReport.exec(original)?.[1];
  const caption = label.normalize("NFC");
  if (
    !year ||
    annualReportTitle.exec(caption)?.[1] !== year ||
    !anchors.every(({ anchor, label }) => {
      const { title } = anchor.properties;
      return (
        typeof title === "string" &&
        title.trim().normalize("NFC") === caption &&
        label.normalize("NFC") === caption
      );
    })
  )
    return;
  return readableStem(caption);
}

export function publicationAttachments(
  publication: PublicationWithAttachments,
  tree: Root,
) {
  const { id, canonicalUrl, revision, objects, attachmentAliases } =
    publication;
  const base = revision.sourcePageUrl ?? canonicalUrl;
  const assets = objects.filter((object) => object.kind === "asset");
  const standalone = assets.length
    ? standaloneSourceFile(publication, tree)
    : undefined;
  const standalonePdfLink =
    standalone?.type === "PDF" && standalone.link.properties.title === undefined
      ? standalone.link
      : undefined;
  const byUrl = new Map<string, PublicPublicationObject | null>();
  const captionOwners = new Map<string, string | null>();
  function reserveCaption(name: string | undefined, sha256: string) {
    if (!name) return;
    const key = name.toLowerCase();
    const owner = captionOwners.get(key);
    captionOwners.set(
      key,
      owner === undefined || owner === sha256 ? sha256 : null,
    );
  }
  function register(url: string, asset: PublicPublicationObject) {
    const key = documentUrl(url, base);
    if (!key) return;
    const existing = byUrl.get(key);
    byUrl.set(key, existing === undefined || existing === asset ? asset : null);
  }
  for (const asset of assets) {
    if (asset.sourceUrl) register(asset.sourceUrl, asset);
    reserveCaption(readableStem(asset.filename), asset.sha256);
    reserveCaption(readableStem(asset.altText), asset.sha256);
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
  const links = new Map<string, AttachmentLink[]>();
  let placeholderCount = 0;
  if (byUrl.size)
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "a" || typeof node.properties.href !== "string")
        return;
      const key = documentUrl(node.properties.href, base);
      const asset = key && byUrl.get(key);
      if (!asset) return;
      // The importer emits these exact wrappers for unnamed nested files.
      // Ordinary occurrences of 文件 can be part of the author's sentence.
      const [first] = node.children;
      const previous =
        index === undefined ? undefined : parent?.children[index - 1];
      const next =
        index === undefined ? undefined : parent?.children[index + 1];
      const generatedLabel =
        node.children.length === 1 &&
        first?.type === "text" &&
        first.value === "文件" &&
        previous?.type === "text" &&
        next?.type === "text" &&
        ((previous.value.endsWith("（另附") && next.value.startsWith("）")) ||
          (previous.value.endsWith("《") && next.value.startsWith("》")));
      const group = links.get(asset.sha256) ?? [];
      const label = linkLabel(node);
      const caption = documentCaption(label);
      reserveCaption(caption, asset.sha256);
      reserveCaption(readableStem(node.properties.title), asset.sha256);
      const archiveLabel =
        parent?.type === "element" && parent.tagName === "p"
          ? standaloneArchiveLabel(parent, node)
          : undefined;
      group.push({
        anchor: node,
        label,
        caption,
        placeholderOrder: generatedLabel ? placeholderCount++ : undefined,
        standalonePdf:
          node === standalonePdfLink &&
          asset.contentType === "application/pdf" &&
          asset.sourceUrl !== null &&
          key === documentUrl(asset.sourceUrl, base),
        archiveLabel:
          archiveLabel &&
          parent?.type === "element" &&
          tree.children.includes(parent) &&
          asset.sourceUrl &&
          key === documentUrl(asset.sourceUrl, base)
            ? archiveLabel
            : undefined,
      });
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
  const title = publicationTitleStem(revision.title, downloadTitleBytes);
  return assets.map((asset, index) => {
    const anchors = links.get(asset.sha256) ?? [];
    const extension = publicationExtension(asset);
    // The crawler labels a player without a caption “视频”. Keep that text
    // in the article and let the article title name the recording.
    const video =
      asset.contentType.startsWith("video/") || extension === ".mp4";
    const audio = asset.contentType === "audio/mpeg" || extension === ".mp3";
    const labels = anchors.map(({ label }) => {
      // The importer also supplies a generic label for legacy MP3 links.
      return audio && label === "音频" ? "" : label;
    });
    const names = anchors
      .flatMap(({ anchor }, index) => [anchor.properties.title, labels[index]])
      .filter((name) => !video || name !== "视频");
    const caption = anchors.find(({ label }) => label)?.caption;
    const documentTitle =
      caption &&
      captionOwners.get(caption.toLowerCase()) === asset.sha256 &&
      anchors.every((link) => !link.label || link.caption === caption)
        ? caption
        : undefined;
    const uploadedName = sourceName(asset.sourceUrl);
    const reportCaption = annualReportCaption(asset, uploadedName, anchors);
    const codedSourceStem = codedUploadName(uploadedName);
    const filenameStem = asset.filename?.replace(suffix, "").toLowerCase();
    const filenameIsCodedSource =
      documentTitle &&
      codedSourceStem &&
      filenameStem === codedSourceStem.toLowerCase();
    const name = [
      filenameIsCodedSource ? undefined : asset.filename,
      ...names.filter(
        (name) =>
          typeof name === "string" && name.length <= 2048 && suffix.test(name),
      ),
      asset.altText,
      reportCaption &&
      captionOwners.get(reportCaption.toLowerCase()) === asset.sha256
        ? reportCaption
        : undefined,
      sourceLabel(uploadedName, labels, documentTitle),
      ...names,
    ]
      .map(readableStem)
      .find(Boolean);
    const generatedVideoLabel =
      asset.contentType === "video/mp4" &&
      extension === ".mp4" &&
      descriptiveStem(title) &&
      !sourceFileTypes.has(title) &&
      name &&
      name !== title
        ? wechatVideoPlaceholder(anchors, name)
        : undefined;
    const hasReadableName = descriptiveStem(name);
    const label =
      (generatedVideoLabel ? title : undefined) ??
      name ??
      `${title ?? "Attachment"}${assets.length > 1 ? ` - ${index + 1}` : ""}`;
    let stem = label;
    for (let number = 2; usedStems.has(stem.toLowerCase()); number++)
      stem = `${label} (${number})`;
    usedStems.add(stem.toLowerCase());
    const filename = stem + (extension || ".bin");
    const url = `${asset.url}?publication=${encodeURIComponent(id)}`;
    const standaloneTitle = name ?? title;
    const standalonePdfLabel =
      anchors[0]?.standalonePdf &&
      extension === ".pdf" &&
      descriptiveStem(standaloneTitle) &&
      !sourceFileTypes.has(standaloneTitle) &&
      !/^(?:attachment|file|pdf)$/i.test(standaloneTitle) &&
      !codedUploadName(`${standaloneTitle}.pdf`)
        ? filename
        : undefined;
    return {
      asset,
      anchors,
      stem,
      filename,
      url,
      hasReadableName,
      extension,
      standalonePdfLabel,
      generatedVideoLabel,
    };
  });
}

export function linkPublicationAttachments(
  attachments: ReturnType<typeof publicationAttachments>,
) {
  const byExtension = new Map<string, { sha256: string; order: number }[]>();
  for (const { asset, anchors, extension, hasReadableName } of attachments) {
    if (hasReadableName || !extension) continue;
    const order = anchors.find(
      ({ placeholderOrder }) => placeholderOrder !== undefined,
    )?.placeholderOrder;
    if (order === undefined) continue;
    const files = byExtension.get(extension) ?? [];
    files.push({ sha256: asset.sha256, order });
    byExtension.set(extension, files);
  }
  const unnamedLabels = new Map<string, string>();
  for (const [extension, files] of byExtension) {
    const type = extension.slice(1).toUpperCase();
    files.sort((a, b) => a.order - b.order);
    for (const [index, { sha256 }] of files.entries())
      unnamedLabels.set(
        sha256,
        `${type} 文件${files.length === 1 ? "" : `（${index + 1}）`}`,
      );
  }
  for (const {
    asset,
    anchors,
    filename,
    url,
    hasReadableName,
    stem,
    extension,
    standalonePdfLabel,
    generatedVideoLabel,
  } of attachments) {
    const placeholderLabel = hasReadableName
      ? filename
      : unnamedLabels.get(asset.sha256);
    for (const { anchor, placeholderOrder, archiveLabel } of anchors) {
      if (
        archiveLabel?.extension === extension &&
        hasReadableName &&
        !/^(?:attachment|file|archive|rar|zip)(?:[\s_-]+\d+|\s+\(\d+\))?$/i.test(
          stem,
        ) &&
        !codedUploadName(filename)
      )
        archiveLabel.text.value = filename;
      const [text] = anchor.children;
      if (
        extension === ".mp4" &&
        anchor.children.length === 1 &&
        text?.type === "text" &&
        (text.value === generatedVideoLabel ||
          (asset.contentType === "application/pdf" &&
            /\.pdf$/i.test(text.value) &&
            text.value.slice(0, -4) === stem))
      )
        text.value = filename;
      linkPublicationAttachment(
        anchor,
        filename,
        url,
        placeholderOrder === undefined ? standalonePdfLabel : placeholderLabel,
        hasReadableName,
      );
    }
  }
}

function legacyPathLabel(
  anchor: Element,
  filename: string,
  hasReadableName: boolean,
) {
  if (anchor.children.length !== 1) return;
  let [label] = anchor.children;
  while (
    label.type === "element" &&
    (label.tagName === "strong" || label.tagName === "em") &&
    label.children.length === 1
  )
    [label] = label.children;
  if (label.type !== "text") return;
  const basename = legacyUploadPath.exec(label.value.trim())?.[1];
  if (!basename || /[?#\p{Cc}\p{Cf}]/u.test(basename)) return;
  if (basename === filename) return label;
  if (!hasReadableName) return;

  const pathExtension = suffix.exec(basename)?.[0];
  const savedExtension = suffix.exec(filename)?.[0];
  if (
    !pathExtension ||
    !savedExtension ||
    (pathExtension.toLowerCase() !== savedExtension.toLowerCase() &&
      !(
        wordFileExtension.test(pathExtension) &&
        wordFileExtension.test(savedExtension)
      )) ||
    basename.slice(0, -pathExtension.length).trimEnd().normalize("NFC") !==
      filename.slice(0, -savedExtension.length)
  )
    return;
  return label;
}

function linkPublicationAttachment(
  anchor: Element,
  filename: string,
  url: string,
  placeholderLabel: string | undefined,
  hasReadableName: boolean,
) {
  const legacy = legacyPathLabel(anchor, filename, hasReadableName);
  const [label] = anchor.children;
  if (legacy) legacy.value = filename;
  else if (anchor.children.length === 1 && label?.type === "text") {
    const text = label.value.trim();
    // Keep descriptive prose and images. Some legacy links show only the
    // URL or an autogenerated filename in the paragraph itself.
    if (placeholderLabel) label.value = placeholderLabel;
    else if (
      /^https?:\/\/\S+$/i.test(text) ||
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
