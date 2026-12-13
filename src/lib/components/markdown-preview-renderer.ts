import rehypeKatex from "rehype-katex";
import {
  createMarkdownPipeline,
  embeddedHeadingOffset,
  type MarkdownRenderOptions,
  normalizeMarkdownInput,
} from "./markdown-preview-processor";

const getProcessor = createMarkdownPipeline(rehypeKatex);

export function renderMarkdown(
  value: string,
  options: MarkdownRenderOptions = {},
) {
  try {
    return String(
      getProcessor(options).processSync(normalizeMarkdownInput(value)),
    );
  } catch {
    return "";
  }
}

export function renderEmbeddedMarkdown(
  value: string,
  options: Omit<MarkdownRenderOptions, "headingOffset"> = {},
) {
  return renderMarkdown(value, {
    ...options,
    headingOffset: embeddedHeadingOffset,
  });
}
