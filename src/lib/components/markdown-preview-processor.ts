import type { Root } from "hast";
import rehypeAttr from "rehype-attr";
import rehypeStringify from "rehype-stringify";
import remarkBreaks from "remark-breaks";
import remarkDirective from "remark-directive";
import remarkEmoji from "remark-emoji";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { type PluggableList, type Plugin, unified } from "unified";
import {
  rehypeNormalizeMarkdownElements,
  remarkCalloutDirectives,
  remarkImageAttributes,
  remarkInlineExtensions,
  remarkShiftHeadings,
} from "./markdown-preview-plugins";
import {
  markdownSanitizeSchema,
  rehypeSanitize,
} from "./markdown-preview-sanitize";

export function normalizeMarkdownInput(value: string) {
  return value.replace(/^::::/gm, ":::");
}

export const embeddedHeadingOffset = 2;

export type MarkdownRenderOptions = {
  headingOffset?: number;
  remarkPlugins?: PluggableList;
};

function createProcessor(
  renderMath: Plugin<[], Root>,
  options: MarkdownRenderOptions,
) {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(remarkEmoji)
    .use(remarkCalloutDirectives)
    .use(remarkImageAttributes)
    .use(remarkInlineExtensions)
    .use(remarkShiftHeadings, { offset: options.headingOffset ?? 0 });

  if (options.remarkPlugins?.length) {
    processor.use({ plugins: options.remarkPlugins });
  }

  return processor
    .use(remarkBreaks)
    .use(remarkRehype)
    .use(rehypeAttr, {})
    .use(rehypeSanitize, markdownSanitizeSchema)
    .use(renderMath)
    .use(rehypeNormalizeMarkdownElements)
    .use(rehypeStringify);
}

const noRemarkPlugins: PluggableList = [];

// A frozen processor can render every comment in a thread. Keep separate
// caches for synchronous server rendering and on-demand editor previews.
export function createMarkdownPipeline(renderMath: Plugin<[], Root>) {
  const processorsByRemarkPlugins = new WeakMap<
    PluggableList,
    Map<number, ReturnType<typeof createProcessor>>
  >();

  return function getProcessor(options: MarkdownRenderOptions) {
    const remarkPlugins = options.remarkPlugins?.length
      ? options.remarkPlugins
      : noRemarkPlugins;
    const headingOffset = options.headingOffset ?? 0;

    let byHeadingOffset = processorsByRemarkPlugins.get(remarkPlugins);
    if (!byHeadingOffset) {
      byHeadingOffset = new Map();
      processorsByRemarkPlugins.set(remarkPlugins, byHeadingOffset);
    }

    let processor = byHeadingOffset.get(headingOffset);
    if (!processor) {
      processor = createProcessor(renderMath, { headingOffset, remarkPlugins });
      byHeadingOffset.set(headingOffset, processor);
    }
    return processor;
  };
}
