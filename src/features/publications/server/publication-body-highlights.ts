import type { Element, ElementContent, Root, Text } from "hast";
import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { unified } from "unified";

const fragments = unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeStringify);

const maxHtmlLength = 512 * 1024;
const maxExcerpts = 16;
const boundary = "\0";
const whitespace = /(?<hanGap>(?<=\p{Script=Han})\s+(?=\p{Script=Han}))|\s+/gu;
const lineTags = new Set([
  "br",
  "blockquote",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "p",
]);
const isolatedTags = new Set(["caption", "figure", "table", "td", "th"]);
const skippedTags = new Set([
  "code",
  "hr",
  "iframe",
  "img",
  "mark",
  "math",
  "noscript",
  "pre",
  "script",
  "style",
  "svg",
  "template",
]);

type TextAt = {
  node: Text;
  parent: Root | Element;
  index: number;
  start: number;
};
type Range = { start: number; end: number };

function articleText(tree: Root) {
  const nodes: TextAt[] = [];
  const parts: string[] = [];
  let length = 0;
  function append(text: string) {
    parts.push(text);
    length += text.length;
  }
  function collect(parent: Root | Element, depth: number) {
    for (const [index, node] of parent.children.entries()) {
      if (node.type === "text") {
        nodes.push({ node, parent, index, start: length });
        append(node.value);
      }
      if (node.type !== "element") continue;
      const { ariaHidden, className, hidden } = node.properties;
      if (
        depth >= 128 ||
        skippedTags.has(node.tagName) ||
        hidden ||
        ariaHidden === true ||
        ariaHidden === "true" ||
        (Array.isArray(className) &&
          className.some(
            (part) => part === "katex" || part === "katex-display",
          ))
      ) {
        append(boundary);
        continue;
      }
      const gap = isolatedTags.has(node.tagName)
        ? boundary
        : lineTags.has(node.tagName)
          ? " "
          : "";
      if (gap) append(gap);
      collect(node, depth + 1);
      if (gap) append(gap);
    }
  }
  collect(tree, 0);
  return { nodes, value: parts.join("") };
}

// Track original UTF-16 offsets while folding layout whitespace. Copying
// Chinese text from separate paragraphs can insert spaces between Han letters.
function normalizeWithOffsets(value: string) {
  const offsets = new Uint32Array(value.length);
  const parts: string[] = [];
  let normalizedOffset = 0;
  let rawOffset = 0;
  function appendThrough(end: number) {
    parts.push(value.slice(rawOffset, end));
    while (rawOffset < end) offsets[normalizedOffset++] = rawOffset++;
  }
  for (const match of value.matchAll(whitespace)) {
    appendThrough(match.index);
    if (!match.groups?.hanGap) {
      parts.push(" ");
      offsets[normalizedOffset++] = rawOffset;
    }
    rawOffset += match[0].length;
  }
  appendThrough(value.length);
  return { text: parts.join(""), offsets };
}

function matchedRanges(value: string, excerpts: Set<string>) {
  const { text, offsets } = normalizeWithOffsets(value);
  const matches: Range[] = [];
  for (const excerpt of excerpts) {
    const needle = normalizeWithOffsets(excerpt).text;
    const at = text.indexOf(needle);
    if (at !== -1)
      matches.push({
        start: offsets[at],
        end: offsets[at + needle.length - 1] + 1,
      });
  }
  matches.sort((a, b) => a.start - b.start);
  const ranges: Range[] = [];
  for (const range of matches) {
    const last = ranges.at(-1);
    if (last && range.start <= last.end)
      last.end = Math.max(last.end, range.end);
    else ranges.push(range);
  }
  return { ranges, matched: matches.length };
}

function markText(nodes: TextAt[], ranges: Range[]) {
  let rangeIndex = ranges.length - 1;
  // Replace text nodes from the end so the recorded child indexes remain valid.
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { node, parent, index, start } = nodes[i];
    const end = start + node.value.length;
    while (rangeIndex >= 0 && ranges[rangeIndex].start >= end) rangeIndex--;
    if (rangeIndex < 0) break;
    if (ranges[rangeIndex].end <= start) continue;
    const children: ElementContent[] = [];
    let cursor = node.value.length;
    for (let j = rangeIndex; j >= 0 && ranges[j].end > start; j--) {
      const from = Math.max(0, ranges[j].start - start);
      const to = Math.min(node.value.length, ranges[j].end - start);
      if (to < cursor)
        children.push({ type: "text", value: node.value.slice(to, cursor) });
      const value = node.value.slice(from, to);
      const text: Text = { type: "text", value };
      children.push(
        value.trim()
          ? {
              type: "element",
              tagName: "mark",
              properties: { className: ["publication-highlight"] },
              children: [text],
            }
          : text,
      );
      cursor = from;
    }
    if (cursor)
      children.push({ type: "text", value: node.value.slice(0, cursor) });
    parent.children.splice(index, 1, ...children.reverse());
  }
}

/** Annotate sanitized article HTML without changing its text or its links. */
export function highlightPublicationBody(
  html: string,
  excerpts: readonly string[],
): { html: string; matched: number } {
  if (!html || html.length > maxHtmlLength) return { html, matched: 0 };
  const candidates = new Set(
    excerpts
      .slice(0, maxExcerpts)
      .map((excerpt) => excerpt.trim())
      .filter(
        (excerpt) =>
          excerpt.length <= 300 &&
          !excerpt.includes(boundary) &&
          Array.from(excerpt).length > 1,
      ),
  );
  if (!candidates.size) return { html, matched: 0 };
  const tree = fragments.parse(html);
  const { nodes, value } = articleText(tree);
  const { ranges, matched } = matchedRanges(value, candidates);
  if (!matched) return { html, matched };
  markText(nodes, ranges);
  return { html: fragments.stringify(tree), matched };
}
