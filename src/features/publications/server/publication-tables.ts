import type { Element, Root } from "hast";
import { SKIP, visit } from "unist-util-visit";
import { layoutLines } from "./publication-markdown-tables";

function elements(parent: Element, tag?: string) {
  return parent.children.filter(
    (node): node is Element =>
      node.type === "element" && (!tag || node.tagName === tag),
  );
}

function textContent(cell: Element) {
  let value = "";
  visit(cell, "text", (text) => {
    value += text.value;
  });
  return value.replace(/\s/g, "");
}

function sameText(cell: Element, original: Element) {
  const text = textContent(cell);
  const reference = textContent(original);
  // Adjacent bold runs in converted Markdown can leave literal ** markers.
  // They may affect alignment checks but the cell content stays untouched.
  return text === reference || text.replaceAll("**", "") === reference;
}

function empty(cell: Element) {
  return cell.children.every(
    (node) => node.type === "text" && !node.value.trim(),
  );
}

function rows(table: Element) {
  return elements(table).flatMap((section) => elements(section, "tr"));
}

// markdownify inserts a blank GFM header for headerless HTML tables. Some
// publishers mark column headings with a row of bold cells instead of th.
function normalizeHeader(table: Element) {
  const [head] = elements(table, "thead");
  const [body] = elements(table, "tbody");
  if (
    !head ||
    !body ||
    !elements(head, "tr").every((row) => elements(row).every(empty))
  )
    return;
  const [first, ...rest] = elements(body, "tr");
  if (
    first &&
    rest.length &&
    elements(first).every(
      (cell) =>
        cell.children.length === 1 &&
        cell.children[0].type === "element" &&
        cell.children[0].tagName === "strong",
    )
  ) {
    for (const cell of elements(first)) cell.tagName = "th";
    head.children = [first];
    body.children = body.children.filter((node) => node !== first);
  } else {
    table.children = table.children.filter((node) => node !== head);
  }
}

// GFM pads short rows on the right, even when a rowspan occupies a column
// on the left. Only copy bounded integer spans after the entire grid agrees.
// No source nodes, links, styles or event handlers enter the sanitized tree.
function restoreSpans(table: Element, original: Element) {
  const rendered = rows(table);
  const source = rows(original);
  if (!rendered.length || rendered.length !== source.length) return;
  const width = elements(rendered[0]).length;
  if (!width || width > 128) return;
  const until = Array<number>(width).fill(0);
  const updates: Element[][] = [];
  for (const [index, row] of source.entries()) {
    const cells = elements(rendered[index]);
    if (cells.length !== width) return;
    const output: Element[] = [];
    let cursor = 0;
    let column = 0;
    for (const originalCell of elements(row)) {
      while (until[column] > index) column++;
      const rowSpan = Number(originalCell.properties.rowSpan ?? 1);
      const colSpan = Number(originalCell.properties.colSpan ?? 1);
      if (
        !Number.isInteger(rowSpan) ||
        rowSpan < 1 ||
        rowSpan + index > source.length ||
        !Number.isInteger(colSpan) ||
        colSpan < 1 ||
        colSpan + column > width
      )
        return;
      const cell = cells[cursor++];
      if (!cell || !sameText(cell, originalCell)) return;
      for (let i = 0; i < colSpan; i++) {
        if (until[column] > index) return;
        until[column++] = index + rowSpan;
        if (i && !empty(cells[cursor++])) return;
      }
      output.push({
        ...cell,
        properties: {
          ...cell.properties,
          ...(rowSpan > 1 && { rowSpan }),
          ...(colSpan > 1 && { colSpan }),
        },
      });
    }
    if (until.some((end) => end <= index) || !cells.slice(cursor).every(empty))
      return;
    updates.push(output);
  }
  for (const [index, row] of rendered.entries()) row.children = updates[index];
}

export function archivedTables(archive: Root) {
  const originals: Element[] = [];
  visit(archive, "element", (node) => {
    if (node.tagName === "table") {
      originals.push(node);
      return SKIP;
    }
  });
  return originals;
}

// Consume the corresponding archive entry before removing a layout table.
// A following data table must still match its own original for merged cells.
function layoutBlocks(table: Element): Element[] | undefined {
  const grid = rows(table);
  if (grid.every((row) => elements(row).every(empty))) return [];
  if (grid.length !== 1) return;
  const [cell, other] = elements(grid[0]);
  if (
    !cell ||
    other ||
    cell.tagName !== "td" ||
    cell.properties.colSpan ||
    cell.properties.rowSpan
  )
    return;
  const lines = layoutLines(cell.children);
  if (lines.length < 3 || lines.length > 4096) return;
  return lines.map((children) => ({
    type: "element",
    tagName: "p",
    properties: {},
    children,
  }));
}

export function formatPublicationTables(tree: Root, originals: Element[]) {
  let position = 0;
  visit(tree, "element", (table, index, parent) => {
    if (table.tagName !== "table" || !parent || index === undefined) return;
    normalizeHeader(table);
    const original = originals[position++];
    if (original) {
      try {
        restoreSpans(table, original);
      } catch {
        // An excessively nested source cell must not break the Markdown page.
      }
    }
    const blocks = layoutBlocks(table);
    if (blocks) {
      parent.children.splice(index, 1, ...blocks);
      return [SKIP, index + blocks.length];
    }
    parent.children[index] = {
      type: "element",
      tagName: "div",
      properties: { className: ["publication-table"] },
      children: [table],
    };
    return SKIP;
  });
}
