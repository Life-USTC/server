import type { Paragraph, Root, RootContent } from "mdast";
import type { Plugin } from "unified";
import { SKIP, visit } from "unist-util-visit";

const priceLabel =
  /(?:费|费用|押金)(?:约为|约|为|是)?[^\S\r\n]*[：:（(]?[^\S\r\n]*$/u;
const aidLabel =
  /(?:资助(?:额度)?|补助)[：:][^\S\r\n]*(?:每人每[年月][：:][^\S\r\n]*)?$/u;
const settlement = /(?:日元|美元|人民币|港元|新台币)(?:支付|计价)/u;
const decimalAmount = String.raw`[ \t\u00a0]*\d+(?:,\d{3})*(?:\.\d{1,2})?`;
const amount = new RegExp(`^${decimalAmount}(?!\\d|[.,]\\d)`, "u");
const prose = /^[\p{Script=Han}\d \t\u00a0，。、；：！？（）(),.;:／]+$/u;
const separator = /[，,、；;]/u;
const priceEnd =
  /^(?:$|[ \t\u00a0\r\n]*(?:[\p{Script=Han}，。、；：！？）．),.;:]|[（(][ \t\u00a0]*\d*\p{Script=Han}|USD\b)|[／/]\p{Script=Han})/u;
const priceUnit =
  /^[／/](?:每|[一二两三四五六七八九十\d]+)?(人次|人|学期|年|月|周|天|小时|分钟|min\b)/u;
const conversion =
  /^[ \t\u00a0]*(?:美元[，,][ \t\u00a0]*)?[（(](?:约为|折合)[¥￥]\d+(?:[，,]\d{3})*(?:\.\d{1,2})?(?=[，,）)])/u;
const pricedHeading = /(?:费|费用)[：:][ \t\u00a0]*\p{Script=Han}{0,12}$/u;
const qualifier =
  /[（(]\d+(?:学时|课时|岁|小时|天|周|月|年)(?:以上|以下)?[）)]/u;
const funding = /资助|补助|捐款|奖学金/u;
const feeTitle =
  /^(?:[一二三四五六七八九十\d]{1,4}[、.．][ \t\u00a0]*)?(?:费用|收费)(?:(?:与|和|及)报名)?[：:]?$/u;
const otherGroup =
  /^[ \t\u00a0]*[，,；;、][ \t\u00a0]*非(\p{Script=Han}{2,12})[ \t\u00a0]*$/u;
const listIntro =
  /(?:捐款|捐助|费用|收费|价格)(?:额度|金额|标准)?(?:如下)?[：:]$/u;
const dollarAmount = String.raw`\$${decimalAmount}`;
const groupedPrices = new RegExp(
  String.raw`^(\p{Script=Han}{1,12}(?:[/／]\p{Script=Han}{1,12})?)[：:][ \t\u00a0]*${dollarAmount}(?:(?<series>(?:[,，][ \t\u00a0]*${dollarAmount})+)|[ \t\u00a0]*[-–—][ \t\u00a0]*${dollarAmount})[ \t\u00a0]*$`,
  "u",
);

function plainText(node: RootContent | undefined) {
  if (node?.type !== "heading" && node?.type !== "paragraph") return "";
  const [text] = node.children;
  return node.children.length === 1 && text?.type === "text" ? text.value : "";
}

function restorePriceList(tree: Root, index: number, source: string) {
  const rows: Paragraph[] = [];
  const labels = new Set<string>();
  let hasSeries = false;
  for (; index < tree.children.length; index++) {
    const node = tree.children[index];
    if (node?.type !== "paragraph") break;
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined || end - start > 1024) break;
    const lines = source.slice(start, end).split(/\r?\n/u);
    const groups = lines.map((line) => groupedPrices.exec(line));
    if (!groups.every((group) => group !== null)) break;
    rows.push(node);
    for (const group of groups) {
      labels.add(group[1]);
      hasSeries ||= Boolean(group.groups?.series);
    }
  }
  // An isolated numeric range does not establish a price list.
  if (labels.size < 2 || !hasSeries) return;
  for (const row of rows) {
    row.children = row.children.map((child) => {
      if (child.type !== "inlineMath") return child;
      const start = child.position?.start.offset;
      const end = child.position?.end.offset;
      return start === undefined || end === undefined
        ? child
        : {
            type: "text",
            value: source.slice(start, end),
            position: child.position,
          };
    });
  }
}

export const remarkPublicationPrices: Plugin<[], Root> = () => (tree, file) => {
  const source = String(file.value);
  if (!source.includes("$")) return;
  let afterFeeTitle: Paragraph | undefined;
  visit(
    tree,
    ["paragraph", "link", "linkReference", "inlineMath"],
    (node, index, parent) => {
      if (node.type === "paragraph") {
        afterFeeTitle = undefined;
        if (parent?.type === "root" && index !== undefined) {
          if (feeTitle.test(plainText(parent.children[index - 1]))) {
            afterFeeTitle = node;
          }
          const intro = plainText(node);
          if (
            intro.length <= 128 &&
            !/[\r\n]/u.test(intro) &&
            listIntro.test(intro)
          ) {
            restorePriceList(parent, index + 1, source);
          }
        }
        return;
      }
      if (node.type !== "inlineMath") return SKIP;
      const bold = parent?.type === "strong";
      if (
        index === undefined ||
        (!bold &&
          parent?.type !== "paragraph" &&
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
      let between = node.value.slice(first.length);
      const suffix = after.slice(second.length).trimEnd();
      const firstUnit = priceUnit.exec(between);
      const secondUnit = priceUnit.exec(suffix);
      const sameUnit =
        firstUnit && secondUnit && firstUnit[1] === secondUnit[1];
      const unitLength = secondUnit?.[0].length ?? 0;
      const tail = suffix.slice(unitLength);
      const spacedDollar = /^[ \t\u00a0]+(?=\$)/u.exec(tail)?.[0];
      const following = parent.children[index + 2];
      if (
        !priceEnd.test(tail) &&
        !(
          bold &&
          /^(?:\*\*|__)/u.test(tail) &&
          parent.position?.end.offset === end + second.length + unitLength + 2
        ) &&
        !(
          spacedDollar &&
          following?.type === "inlineMath" &&
          following.position?.start.offset ===
            end + second.length + unitLength + spacedDollar.length
        )
      )
        return;

      let before = source.slice(Math.max(0, start - 48), start);
      // The imported notices may repeat US before each dollar sign.
      if (before.endsWith("US") !== between.endsWith("US")) return;
      if (before.endsWith("US")) {
        before = before.slice(0, -2);
        between = between.slice(0, -2);
      }
      const exchange = conversion.test(between) && conversion.test(suffix);
      const words = (sameUnit ? between.slice(firstUnit[0].length) : between)
        .replace(conversion, "（")
        .replace(/^[^\S\r\n]*USD\b/u, "")
        .replace(/\/(?=\p{Script=Han})/gu, "");
      if (!prose.test(words)) return;
      if (!(sameUnit && (separator.test(words) || /^(?:到|至)/u.test(words)))) {
        if (bold) return;
        const priceLabels = priceLabel.test(before) && priceLabel.test(words);
        const enclosed =
          /^[ \t\u00a0]*[（(](?:含|包括)/u.test(words) &&
          /^[）)]/u.test(suffix);
        if (!separator.test(words) && !(priceLabels && enclosed)) return;
        const firstGroup =
          parent === afterFeeTitle && index === 1
            ? parent.children[0]
            : undefined;
        const secondGroup = firstGroup && otherGroup.exec(between)?.[1];
        if (
          !priceLabels &&
          !exchange &&
          !(
            aidLabel.test(before) &&
            aidLabel.test(words) &&
            settlement.test(words)
          ) &&
          !(pricedHeading.test(before) && qualifier.test(words)) &&
          !(funding.test(before.trimEnd().slice(-3)) && funding.test(words)) &&
          !(priceLabel.test(before) && /^的?(?:奖学金|补助)/u.test(suffix)) &&
          !(
            secondGroup &&
            firstGroup?.type === "text" &&
            firstGroup.value.replace(/[ \t\u00a0]+$/u, "") === secondGroup
          )
        )
          return;
      }
      parent.children[index] = {
        type: "text",
        value: raw,
        position: node.position,
      };
    },
  );
};
