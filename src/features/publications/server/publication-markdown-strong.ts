import type {
  Heading,
  Paragraph,
  PhrasingContent,
  Root,
  TableCell,
} from "mdast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

const joinedHan = /(?<=\p{Script=Han})\*{4}(?=\p{Script=Han})/gu;
const phrase = String.raw`[\p{L}\p{M}\p{N} \t，。；：！？、（）《》【】“”‘’—·…,.!?;:()-]+`;
const joinedPhrases = new RegExp(
  String.raw`(?<![\\*])\*\*(${phrase}(?:\*{4}${phrase})+)\*\*(?!\*)`,
  "gu",
);
const adjoiningPunctuation = /[，。；：！？、（）《》【】“”‘’—·…-]/u;
const closingAscii = /^[,.!?;:)]/;

type InlineBlock = Heading | Paragraph | TableCell;
type InlineSpan = { node: PhrasingContent; start: number; end: number };

function sourceText(node: InlineBlock | PhrasingContent, markdown: string) {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  return start === undefined || end === undefined
    ? ""
    : markdown.slice(start, end);
}

function plainFormat(node: PhrasingContent, markdown: string): boolean {
  return node.type === "text"
    ? node.value === sourceText(node, markdown)
    : node.type === "strong" &&
        node.children.every((child) => plainFormat(child, markdown));
}

function restorePlainPhrases(block: InlineBlock, markdown: string) {
  const offset = block.position?.start.offset;
  const source = sourceText(block, markdown);
  if (offset === undefined || !source.includes("****")) return;

  const spans: InlineSpan[] = [];
  for (const node of block.children) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    spans.push({ node, start, end });
  }

  // The parser may put punctuation-adjacent delimiters in more than one node.
  // Rebuild only complete plain bold phrases, leaving other inline nodes in place.
  const children: PhrasingContent[] = [];
  let index = 0;
  let changed = false;
  for (const match of source.matchAll(joinedPhrases)) {
    const phrases = match[1].split("****");
    if (
      /\p{N}\*{4}|\*{4}\p{N}/u.test(match[1]) ||
      phrases.some((part) => part !== part.trim() || !/\p{L}/u.test(part))
    )
      continue;
    const start = offset + match.index;
    const end = start + match[0].length;
    while (spans[index]?.end <= start) children.push(spans[index++].node);
    let next = index;
    while (spans[next]?.start < end) next++;
    if (index === next) continue;
    const first = spans[index];
    const last = spans[next - 1];
    if (
      first.start > start ||
      last.end < end ||
      (first.start < start && first.node.type !== "text") ||
      (last.end > end && last.node.type !== "text") ||
      spans
        .slice(index, next)
        .some(({ node, start, end }) =>
          node.type === "text"
            ? node.value !== markdown.slice(start, end)
            : !plainFormat(node, markdown),
        )
    )
      continue;

    let value = phrases[0];
    for (const [i, right] of phrases.slice(1).entries()) {
      const left = phrases[i];
      if (
        !adjoiningPunctuation.test(left.slice(-1)) &&
        !adjoiningPunctuation.test(right[0]) &&
        !left.endsWith("(") &&
        !closingAscii.test(right)
      )
        value += " ";
      value += right;
    }
    if (first.start < start)
      children.push({
        type: "text",
        value: markdown.slice(first.start, start),
      });
    // A bold table cell still qualifies as a table header.
    children.push({ type: "strong", children: [{ type: "text", value }] });
    index = next;
    if (last.end > end) {
      spans[--index] = {
        node: { type: "text", value: markdown.slice(end, last.end) },
        start: end,
        end: last.end,
      };
    }
    changed = true;
  }
  if (changed)
    block.children = children.concat(
      spans.slice(index).map(({ node }) => node),
    );
}

export const remarkPublicationStrong: Plugin<[], Root> = () => (tree, file) => {
  const markdown = String(file.value);
  if (!markdown.includes("****")) return;
  visit(
    tree,
    (node): node is InlineBlock =>
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "tableCell",
    (block) => restorePlainPhrases(block, markdown),
  );
  visit(tree, "strong", (strong) => {
    const source = sourceText(strong, markdown);
    if (!source.startsWith("**") || !source.endsWith("**")) return;
    // Preserve the nested nodes and destinations in already parsed mixed bold.
    const children = strong.children.map((child): PhrasingContent => {
      if (child.type !== "text" || child.value !== sourceText(child, markdown))
        return child;
      const phrases = child.value.split(joinedHan);
      if (phrases.length < 2 || phrases.some((part) => /[*_]/.test(part)))
        return child;
      return { type: "text", value: phrases.join(" ") };
    });
    if (children.some((child, i) => child !== strong.children[i]))
      strong.children = children;
  });
};
