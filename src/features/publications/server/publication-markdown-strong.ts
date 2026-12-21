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
const phraseCharacters = String.raw`[\p{L}\p{M}\p{N} \t，。；：！？、（）《》【】“”‘’—·…,.!?;:()-]`;
const phrase = `${phraseCharacters}+`;
const joinedPhrases = new RegExp(
  String.raw`(?<![\\*])\*\*(${phrase}(?:\*{4}${phrase})+)\*\*(?!\*)`,
  "gu",
);
const adjoiningPunctuation = /[，。；：！？、（）《》【】“”‘’—·…-]/u;
const closingAscii = /^[,.!?;:)]/;
const punctuationRun = /^[“”‘’（）()、，。；：,.!?;:]+$/u;
const label = new RegExp(
  String.raw`(?<![\\*])\*\*((?:${phraseCharacters}|[\u00a0．●◇%％&「」])+)\*\*(?!\*)`,
  "gu",
);
const ordinal = /^(?:\p{N}{1,3}[.．、)）]|（\p{N}{1,3}）|\(\p{N}{1,3}\))$/u;

type InlineBlock = Heading | Paragraph | TableCell;
type InlineSpan = {
  node: PhrasingContent;
  start: number;
  end: number;
  plain: boolean;
};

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

function hasLiteralBold(node: PhrasingContent): boolean {
  return node.type === "text"
    ? node.value.includes("**")
    : node.type === "strong" && node.children.some(hasLiteralBold);
}

function completeChineseRuns(parts: string[]) {
  return (
    parts.some((part) => /\p{Script=Han}/u.test(part)) &&
    parts.every((part, index) => {
      const next = parts[index + 1] ?? "";
      if (/^[1-9]$/.test(part)) {
        // A bare digit needs a list marker or a document quantity unit.
        return (
          (index === 0 &&
            (/^、\p{Script=Han}/u.test(next) ||
              (next === "、" && /^\p{Script=Han}/u.test(parts[2] ?? "")))) ||
          (/[\p{Script=Han}、]$/u.test(parts[index - 1] ?? "") &&
            /^[份页](?:$|[\p{Script=Han}《，。、；：）》】])/u.test(next))
        );
      }
      // Other numeric boundaries can be account masks or authored separators.
      if (
        (index > 0 && /^\p{N}/u.test(part)) ||
        (index < parts.length - 1 && /\p{N}$/u.test(part))
      )
        return false;
      return /\p{L}/u.test(part) || punctuationRun.test(part);
    })
  );
}

function unparsedLabel(
  value: string,
  source: string,
  start: number,
  end: number,
) {
  if (value !== value.trim()) return false;
  const before = source.slice(Math.max(0, start - 2), start);
  const after = source.slice(end, end + 2);
  // CommonMark rejects the delimiter when the punctuation inside it
  // touches a word outside. Require that failure at one edge.
  if (
    !(/^\p{P}/u.test(value) && /[\p{L}\p{N}]$/u.test(before)) &&
    !(/\p{P}$/u.test(value) && /^[\p{L}\p{N}]/u.test(after))
  )
    return false;
  const followingHan = /^\p{Script=Han}/u.test(after);
  if (ordinal.test(value)) return followingHan;
  const hasLetters = /\p{L}/u.test(value);
  if (!hasLetters && !/^[:：、（），。；]$/.test(value)) return false;
  return (
    followingHan ||
    /\p{Script=Han}$/u.test(before) ||
    /\p{Script=Han}/u.test(value) ||
    (hasLetters && /[:：]$/.test(value) && /^\p{N}/u.test(after))
  );
}

function restoreLabels(block: InlineBlock, markdown: string) {
  // Resolve joined runs first. A closing pair from parsed markup and the
  // start of the next run must never be mistaken for a standalone label.
  const children: PhrasingContent[] = [];
  let changed = false;
  for (const [index, node] of block.children.entries()) {
    if (
      node.type !== "text" ||
      !node.value.includes("**") ||
      !plainFormat(node, markdown)
    ) {
      children.push(node);
      continue;
    }
    const text = node.value;
    let cursor = 0;
    for (const match of text.matchAll(label)) {
      const end = match.index + match[0].length;
      // A following bare URL may need this pair as its opening marker.
      // Leave it for remarkPublicationLinks to match against the URL tail.
      if (end === text.length && block.children[index + 1]?.type === "link")
        continue;
      if (!unparsedLabel(match[1], text, match.index, end)) continue;
      if (match.index > cursor)
        children.push({ type: "text", value: text.slice(cursor, match.index) });
      children.push({
        type: "strong",
        children: [{ type: "text", value: match[1] }],
      });
      cursor = end;
      changed = true;
    }
    if (!cursor) children.push(node);
    else if (cursor < text.length)
      children.push({ type: "text", value: text.slice(cursor) });
  }
  if (changed) block.children = children;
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
    spans.push({ node, start, end, plain: plainFormat(node, markdown) });
  }
  const spanContent = ({ node, start, end }: InlineSpan): PhrasingContent =>
    start === node.position?.start.offset
      ? node
      : { type: "text", value: markdown.slice(start, end) };

  // The parser may put punctuation-adjacent delimiters in more than one node.
  // Rebuild only complete plain bold phrases, leaving other inline nodes in place.
  const children: PhrasingContent[] = [];
  let index = 0;
  let changed = false;
  for (const match of source.matchAll(joinedPhrases)) {
    const phrases = match[1].split("****");
    if (phrases.some((part) => part !== part.trim())) continue;
    const completeRun =
      /\p{N}\*{4}|\*{4}\p{N}/u.test(match[1]) ||
      phrases.some((part) => !/\p{L}/u.test(part));
    // Punctuation and numbers are only unambiguous when the imported run
    // occupies the entire block and the parser left actual delimiters behind.
    if (
      completeRun &&
      (match[0].length !== source.length ||
        !completeChineseRuns(phrases) ||
        !block.children.some(hasLiteralBold))
    )
      continue;
    const start = offset + match.index;
    const end = start + match[0].length;
    while (spans[index]?.end <= start)
      children.push(spanContent(spans[index++]));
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
      spans.slice(index, next).some(({ plain }) => !plain)
    )
      continue;

    let value = phrases[0];
    for (const [i, right] of phrases.slice(1).entries()) {
      const left = phrases[i];
      if (
        !completeRun &&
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
    // Keep the original node and a source cursor so repeated matches never
    // copy or validate the remaining text of a long inline node.
    if (last.end > end) spans[--index] = { ...last, start: end };
    changed = true;
  }
  if (changed)
    block.children = children.concat(spans.slice(index).map(spanContent));
}

export const remarkPublicationStrong: Plugin<[], Root> = () => (tree, file) => {
  const markdown = String(file.value);
  if (!markdown.includes("**")) return;
  visit(
    tree,
    (node): node is InlineBlock =>
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "tableCell",
    (block) => {
      restorePlainPhrases(block, markdown);
      restoreLabels(block, markdown);
    },
  );
  if (!markdown.includes("****")) return;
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
