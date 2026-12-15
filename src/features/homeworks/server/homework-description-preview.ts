import type { Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const descriptionParser = unified().use(remarkParse).use(remarkGfm).freeze();
const descriptionPreviewLimit = 240;

function descriptionText(node: Root | RootContent): string {
  switch (node.type) {
    case "text":
    case "inlineCode":
    case "code":
      return node.value;
    case "break":
      return " ";
    case "image":
    case "imageReference":
      return node.alt ?? "";
    default: {
      if (!("children" in node)) return "";
      const separator =
        node.type === "paragraph" ||
        node.type === "heading" ||
        node.type === "emphasis" ||
        node.type === "strong" ||
        node.type === "delete" ||
        node.type === "link" ||
        node.type === "linkReference" ||
        node.type === "tableCell"
          ? ""
          : " ";
      return node.children.map(descriptionText).join(separator);
    }
  }
}

export function homeworkDescriptionPreview(content: string | null | undefined) {
  if (!content?.trim()) return "";
  const text = descriptionText(descriptionParser.parse(content))
    .replace(/\s+/g, " ")
    .trim();
  const characters = Array.from(text);
  return characters.length <= descriptionPreviewLimit
    ? text
    : `${characters
        .slice(0, descriptionPreviewLimit - 1)
        .join("")
        .trimEnd()}…`;
}
