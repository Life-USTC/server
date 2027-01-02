import assert from "node:assert/strict";
import { test } from "node:test";
import { highlightPublicationBody } from "./publication-body-highlights";

const marked = (value: string) =>
  `<mark class="publication-highlight">${value}</mark>`;

test("mark literal excerpts in place across paragraphs and inline formatting", () => {
  const html =
    "<p>新年第一天　<strong>晚七点整</strong></p>\n" +
    '<p><a href="/place">西区礼堂</a> 免票入场</p>' +
    '<p><img src="/poster" alt="未经核实的图片内容"></p>';
  assert.deepEqual(
    highlightPublicationBody(html, [
      "新年第一天 晚七点整\n西区礼堂 免票入场",
      "西区礼堂 免票入场",
      "新年第一天 晚七点整\n西区礼堂 免票入场",
      "未经核实的图片内容",
    ]),
    {
      matched: 2,
      html:
        `<p>${marked("新年第一天　")}<strong>${marked("晚七点整")}</strong></p>\n` +
        `<p><a href="/place">${marked("西区礼堂")}</a>${marked(" 免票入场")}</p>` +
        '<p><img src="/poster" alt="未经核实的图片内容"></p>',
    },
  );
});

test("ordinary word spacing is preserved and only the first occurrence is highlighted", () => {
  assert.deepEqual(
    highlightPublicationBody(
      "<p>Apply&nbsp; here. Apply here. Applyhere.</p>",
      ["Apply here", "Apply here."],
    ),
    {
      matched: 2,
      html: `<p>${marked("Apply  here.")} Apply here. Applyhere.</p>`,
    },
  );
  const html = "<p>Canceled today.</p>";
  assert.deepEqual(highlightPublicationBody(html, ["Canceledtoday"]), {
    html,
    matched: 0,
  });
});

test("render escaped text without touching attributes, hidden content or non-prose", () => {
  const html =
    '<p><a href="/docs?text=ABC">ABC &lt;details&gt;</a></p>' +
    '<p>活动<code>代码内容</code>结束<span aria-hidden="true">隐藏内容</span></p>' +
    '<p>第一段<img alt="海报" src="/poster">第二段</p>';
  assert.deepEqual(
    highlightPublicationBody(html, [
      "ABC <details>",
      "text=ABC",
      "活动结束",
      "代码内容",
      "隐藏内容",
      "第一段第二段",
    ]),
    {
      matched: 1,
      html: html.replace(
        "ABC &lt;details&gt;</a>",
        `${marked("ABC &#x3C;details>")}</a>`,
      ),
    },
  );
});

test("highlight a single table cell and reject excerpts that span separate cells", () => {
  const html =
    "<table><tbody><tr><td>活动时间</td><td>周三下午</td></tr></tbody></table>";
  assert.deepEqual(
    highlightPublicationBody(html, ["活动时间 周三下午", "周三下午"]),
    {
      matched: 1,
      html: html.replace("周三下午", marked("周三下午")),
    },
  );
});
