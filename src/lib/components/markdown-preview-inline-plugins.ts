import type { Root as MdastRoot, Text } from "mdast";
import { visit } from "unist-util-visit";
import type {
  InlineExtensionNode,
  MarkdownChild,
  MutableMarkdownParent,
} from "./markdown-preview-types";

function inlineExtensionNode(tagName: string, value: string) {
  return {
    type: "inlineExtension",
    data: { hName: tagName },
    children: [{ type: "text", value }],
  } satisfies InlineExtensionNode;
}

function replaceTextWithInlineTokens(
  value: string,
  pattern: RegExp,
  tokenToNode: (token: string) => MarkdownChild,
) {
  const children: MarkdownChild[] = [];
  let cursor = 0;
  let match = pattern.exec(value);

  while (match !== null) {
    if (match.index > cursor) {
      children.push({
        type: "text",
        value: value.slice(cursor, match.index),
      });
    }
    children.push(tokenToNode(match[0]));
    cursor = pattern.lastIndex;
    match = pattern.exec(value);
  }

  if (children.length === 0) return null;
  if (cursor < value.length) {
    children.push({ type: "text", value: value.slice(cursor) });
  }
  return children;
}

export function remarkInlineExtensions(options?: {
  preservePlusSuffixes?: boolean;
}) {
  // Only publications opt in. A double plus attached to an ASCII word or
  // number can be part of the name, and a longer plus run is literal.
  const insertion = options?.preservePlusSuffixes
    ? /(?<![A-Za-z0-9+])\+\+[^+\n]+\+\+(?!\+)/
    : /\+\+[^+\n]+\+\+/;
  const remaining = /==[^=\n]+==|~[^~\n]+~|\^[^^\n]+\^/;
  const pattern = new RegExp(`${insertion.source}|${remaining.source}`, "g");
  return (tree: unknown) => {
    visit(tree as MdastRoot, "text", (node: Text, index, parent) => {
      const mutableParent = parent as MutableMarkdownParent | undefined;
      if (index === undefined || !parent || parent.type === "link") return;
      const value = String(node.value ?? "");
      const children = replaceTextWithInlineTokens(value, pattern, (token) => {
        if (token.startsWith("++")) {
          return inlineExtensionNode("ins", token.slice(2, -2));
        }
        if (token.startsWith("==")) {
          return inlineExtensionNode("mark", token.slice(2, -2));
        }
        if (token.startsWith("~")) {
          return inlineExtensionNode("sub", token.slice(1, -1));
        }
        return inlineExtensionNode("sup", token.slice(1, -1));
      });
      if (!children) return;
      mutableParent?.children.splice(index, 1, ...children);
    });
  };
}
