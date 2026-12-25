import type { Link, Root, Text } from "mdast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

const asciiDomainLabel = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const mailtoWithStop = new RegExp(
  String.raw`^mailto:([a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@${asciiDomainLabel}(?:\.${asciiDomainLabel})+)(?:。|%e3%80%82)$`,
  "i",
);
const parenthesizedWwwHost = new RegExp(
  String.raw`^(www\.(?:${asciiDomainLabel}\.)+[a-z]{2,63})）(?=$|[\p{Script=Han}。，；：、！？“”])`,
  "iu",
);

// GFM can consume a closing parenthesis and the following sentence as part
// of an unmarked URL. A Chinese filename or query may itself use punctuation.
const boundary = /[。），；、](?=$|[\p{Script=Han}。，；、：！？“”《（—,→*-])/u;
const escapedBangPath =
  /^https?:\/\/[a-z0-9.-]+(?::\d+)?\/(?:[\w./~+-]|%[0-9a-f]{2}|\\_|\\!(?=[\w./~%+-]))+$/i;

export const splitFileIconClass = "publication-split-file-icon";
export const fileIconMarkdown =
  /^!\[\]\((\/api\/publications\/images\/[a-f0-9]{64})\)$/;

function destination(text: string) {
  const split = text.search(boundary);
  if (split < 0) return text;
  const prefix = text.slice(0, split);
  const rest = text.slice(split);
  if (
    !/^[!-~]+$/.test(prefix) ||
    (rest.length > 1 && !rest.startsWith("）") && /[?#]/.test(prefix)) ||
    // An ideographic stop can also be the separator in a Unicode hostname.
    (rest.startsWith("。") &&
      /^https?:\/\/[^/]+$/i.test(prefix) &&
      /^。[^。，；！？/]+\//.test(rest)) ||
    /^[。），；、][^。！？；，、/]*\.\w+(?:$|[?#])/.test(rest)
  )
    return text;
  return prefix;
}

// Two parenthesized addresses can arrive as a single link. Restore a second
// complete address only at a clear delimiter. Never parse the prose as markup.
function followingText(value: string) {
  const nodes: (Text | Link)[] = [];
  let start = 0;
  for (const match of value.matchAll(
    /(?<=[（：，；、。])https?:\/\/[\w./~%?&=:#-]+(?=$|[。），；、])/gi,
  )) {
    const url = match[0];
    if (!URL.canParse(url)) continue;
    nodes.push({ type: "text", value: value.slice(start, match.index) });
    nodes.push({ type: "link", url, children: [{ type: "text", value: url }] });
    start = match.index + url.length;
  }
  if (start < value.length)
    nodes.push({ type: "text", value: value.slice(start) });
  return nodes;
}

export const remarkPublicationLinks: Plugin<[], Root> = () => (tree, file) => {
  const source = String(file.value);
  visit(tree, "link", (link, index, parent) => {
    const [label] = link.children;
    const start = link.position?.start.offset;
    if (link.url.startsWith("mailto:")) {
      if (
        start === undefined ||
        source[start] !== "[" ||
        link.children.length !== 1 ||
        label?.type !== "text"
      )
        return;
      const address = mailtoWithStop.exec(link.url)?.[1];
      if (!address) return;
      const visible = label.value.trim().replace(/。$/, "");
      const target = `mailto:${address}`;
      if (!visible) {
        // Some editors made the final stop a separate link to the same address.
        const adjacent =
          index === undefined ? undefined : parent?.children[index - 1];
        if (
          label.value !== "。" ||
          adjacent?.type !== "link" ||
          adjacent.position?.end.offset !== start ||
          adjacent.url !== target ||
          adjacent.children.length !== 1 ||
          adjacent.children[0]?.type !== "text" ||
          adjacent.children[0].value !== address
        )
          return;
      }
      // Preserve the original target when the label shows another address.
      if (/[@＠]/.test(visible) && visible !== address) return;
      link.url = target;
      return;
    }
    if (
      !parent ||
      index === undefined ||
      link.children.length !== 1 ||
      label?.type !== "text"
    )
      return;

    const end = link.position?.end.offset;
    const previous = parent.children[index - 1];
    if (/^www\./i.test(label.value) && link.url === `http://${label.value}`) {
      // GFM also creates these links in a text-node transform without source
      // positions. An explicit Markdown link has its full syntax in the span.
      if (
        previous?.type !== "text" ||
        !previous.value.endsWith("（") ||
        (link.position && source.slice(start, end) !== label.value)
      )
        return;
      const host = parenthesizedWwwHost.exec(label.value)?.[1];
      if (!host || host.length > 253) return;
      const parsed = URL.parse(link.url);
      if (parsed?.username || parsed?.password) return;
      parent.children.splice(index + 1, 0, {
        type: "text",
        value: label.value.slice(host.length),
      });
      link.url = `http://${host}`;
      label.value = host;
      return;
    }
    if (
      label.value !== link.url ||
      !/^https?:\/\//i.test(link.url) ||
      (/\\(?!_)/.test(link.url) && !escapedBangPath.test(link.url))
    )
      return;

    // Only a bare autolink occupies the exact source span of its URL.
    // Explicit links, including angle brackets, carry their own destinations.
    if (
      start === undefined ||
      end === undefined ||
      source.slice(start, end) !== link.url
    )
      return;

    // GFM retains Markdown escapes in bare links. An escaped bang needs
    // a plain path continuation, with no query or fragment.
    const text = link.url.replace(/\\([_!])/g, "$1");
    const prefix = destination(text);
    // A closing bold marker can be swallowed with the punctuation. Require
    // matching, unescaped markers immediately on both sides of the address.
    const stars = prefix.match(/(?<!\*)\*{2}(?:\*{2})?$/)?.[0];
    const bold =
      stars &&
      previous?.type === "text" &&
      previous.value.endsWith(stars) &&
      source.slice(start - stars.length, start) === stars &&
      !["*", "\\"].includes(source[start - stars.length - 1]);
    const target = bold ? prefix.slice(0, -stars.length) : prefix;
    if (target === link.url) return;
    const parsed = URL.parse(target);
    if (!parsed || parsed.username || parsed.password) return;
    link.url = target;
    label.value = target;
    if (bold) {
      previous.value = previous.value.slice(0, -stars.length);
      parent.children.splice(index, 1, { type: "strong", children: [link] });
    }
    if (prefix.length < text.length) {
      const rest = text.slice(prefix.length);
      const tail = parent.children[index + 1];
      const attachment = parent.children[index + 2];
      const tailEnd = tail?.position?.end.offset;
      const markerLength = rest.endsWith("![") ? 2 : rest.endsWith("!") ? 1 : 0;
      if (
        markerLength &&
        parent.type === "paragraph" &&
        tail?.type === "text" &&
        tail.position?.start.offset === end &&
        tailEnd !== undefined &&
        attachment?.type === "link" &&
        attachment.children.length === 1 &&
        attachment.children[0]?.type === "text" &&
        tailEnd === attachment.position?.start.offset &&
        source[tailEnd] === "["
      ) {
        const markup = source.slice(end - markerLength, tailEnd);
        if (
          fileIconMarkdown.test(markup) &&
          markup.slice(markerLength) === tail.value
        ) {
          // GFM consumed the start of the image as part of the bare URL.
          // Carry its literal text through sanitization until the revision's
          // image registry and download links can confirm it.
          parent.children.splice(
            index + 1,
            1,
            ...followingText(rest.slice(0, -markerLength)),
            {
              type: "text",
              value: markup,
              data: {
                hName: "span",
                hProperties: { className: [splitFileIconClass] },
              },
            },
          );
          return;
        }
      }
      parent.children.splice(index + 1, 0, ...followingText(rest));
    }
  });
};
