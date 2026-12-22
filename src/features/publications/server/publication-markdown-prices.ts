import type { Root } from "mdast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

const priceLabel =
  /(?:费|费用|押金)(?:约为|约|为)?[^\S\r\n]*[：:（(]?[^\S\r\n]*$/u;
const aidLabel =
  /(?:资助(?:额度)?|补助)[：:][^\S\r\n]*(?:每人每[年月][：:][^\S\r\n]*)?$/u;
const settlement = /(?:日元|美元|人民币|港元|新台币)(?:支付|计价)/u;
const amount = /^[ \t\u00a0]*\d+(?:,\d{3})*(?:\.\d{1,2})?(?!\d|[.,]\d)/u;
const prose = /^[\p{Script=Han}\d \t\u00a0，。、；：！？（）(),.;:／]+$/u;
const separator = /[，,、；;]/u;
const priceEnd =
  /^(?:$|[ \t\u00a0\r\n]*(?:[\p{Script=Han}，。、；：！？）),.;:]|[（(][ \t\u00a0]*\d*\p{Script=Han}|USD\b)|[／/]\p{Script=Han})/u;

export const remarkPublicationPrices: Plugin<[], Root> = () => (tree, file) => {
  const source = String(file.value);
  if (!source.includes("$")) return;
  visit(tree, "inlineMath", (node, index, parent) => {
    if (
      index === undefined ||
      (parent?.type !== "paragraph" &&
        parent?.type !== "heading" &&
        parent?.type !== "tableCell")
    )
      return;
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined || end - start > 256) return;
    const raw = source.slice(start, end);
    // Multi-dollar delimiters, code and authored Markdown have their own syntax.
    if (raw !== `$${node.value}$` || /[\r\n]/u.test(raw)) return;
    const first = amount.exec(node.value)?.[0];
    const after = source.slice(end, end + 48);
    const second = amount.exec(after)?.[0];
    if (!first || !second) return;
    const suffix = after.slice(second.length).trimEnd();
    const spacedDollar = /^[ \t\u00a0]+(?=\$)/u.exec(suffix)?.[0];
    const following = parent.children[index + 2];
    if (
      !priceEnd.test(suffix) &&
      !(
        spacedDollar &&
        following?.type === "inlineMath" &&
        following.position?.start.offset ===
          end + second.length + spacedDollar.length
      )
    )
      return;

    let before = source.slice(Math.max(0, start - 48), start);
    let between = node.value.slice(first.length);
    // The imported notices may repeat US before each dollar sign.
    if (before.endsWith("US") !== between.endsWith("US")) return;
    if (before.endsWith("US")) {
      before = before.slice(0, -2);
      between = between.slice(0, -2);
    }
    const words = between
      .replace(/^[^\S\r\n]*USD\b/u, "")
      .replace(/\/(?=\p{Script=Han})/gu, "");
    if (!separator.test(words) || !prose.test(words)) return;
    if (
      !(priceLabel.test(before) && priceLabel.test(words)) &&
      !(aidLabel.test(before) && aidLabel.test(words) && settlement.test(words))
    )
      return;
    parent.children[index] = {
      type: "text",
      value: raw,
      position: node.position,
    };
  });
};
