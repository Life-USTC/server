import type { Root } from "hast";
import type { PluggableList } from "unified";
import { EXIT, visit } from "unist-util-visit";
import {
  createMarkdownPipeline,
  embeddedHeadingOffset,
  normalizeMarkdownInput,
} from "./markdown-preview-processor";

// Match the elements rehype-katex accepts after sanitization, including
// fenced math and plugin output. Dollar signs in code are ordinary text.
function hasMath(tree: Root) {
  let found = false;
  visit(tree, "element", ({ properties }) => {
    const classes = properties.className;
    if (
      Array.isArray(classes) &&
      (classes.includes("language-math") ||
        classes.includes("math-inline") ||
        classes.includes("math-display"))
    ) {
      found = true;
      return EXIT;
    }
  });
  return found;
}

const getProcessor = createMarkdownPipeline(() => async (tree, file) => {
  if (!hasMath(tree)) return;
  const { default: rehypeKatex } = await import("rehype-katex");
  rehypeKatex()(tree, file);
});

export async function renderPreview(
  content: string,
  remarkPlugins?: PluggableList,
) {
  const processor = getProcessor({
    headingOffset: embeddedHeadingOffset,
    remarkPlugins,
  });
  return String(await processor.process(normalizeMarkdownInput(content)));
}
