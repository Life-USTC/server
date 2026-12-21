import type { Element, ElementContent, Root } from "hast";
import { SKIP, visit } from "unist-util-visit";
import { layoutLines } from "./publication-markdown-tables";

function elements(parent: Element, tag?: string) {
  return parent.children.filter(
    (node): node is Element =>
      node.type === "element" && (!tag || node.tagName === tag),
  );
}

function cellText(cell: Element) {
  let value = "";
  visit(cell, "text", (text) => {
    value += text.value;
  });
  return value;
}

function textContent(cell: Element) {
  return cellText(cell).replace(/\s/g, "");
}

function sameText(cell: Element, original: Element) {
  const text = textContent(cell);
  const reference = textContent(original);
  // Adjacent bold runs in converted Markdown can leave literal ** markers.
  // They may affect alignment checks but the cell content stays untouched.
  return text === reference || text.replaceAll("**", "") === reference;
}

// In full-width biography cells, Markdown can mistake two date ranges for
// strikethrough and a chemical formula for a relative link. Work on a copy of
// the sanitized cell. The archive supplies only comparison text and offsets.
function fullWidthCell(cell: Element, original: Element) {
  let reference = "";
  const breaks = new Set<number>();
  let emphasis = false;
  visit(original, (node) => {
    if (node.type === "text") reference += node.value.replace(/\s/g, "");
    if (node.type !== "element") return;
    if (node.tagName === "p" || node.tagName === "br")
      breaks.add(reference.length);
    if (["i", "em", "b", "strong"].includes(node.tagName)) emphasis = true;
  });
  breaks.delete(0);
  breaks.delete(reference.length);
  const changed = textContent(cell) !== reference;
  if (!changed && !breaks.size) return cell;
  let offset = 0;
  let markers = 0;
  function text(content: string): ElementContent[] {
    const parts: ElementContent[] = [];
    let value = "";
    for (const ch of content) {
      if (/\s/.test(ch)) {
        if (breaks.delete(offset)) {
          if (value) parts.push({ type: "text", value });
          parts.push({
            type: "element",
            tagName: "br",
            properties: {},
            children: [],
          });
          value = "";
          continue;
        }
      } else {
        // Preserve author asterisks and strip only surplus emphasis markers.
        if (emphasis && ch === "*" && reference[offset] !== "*") {
          markers++;
          continue;
        }
        if (ch === "\\" && reference[offset] === "_") continue;
        offset += ch.length;
      }
      value += ch;
    }
    if (value) parts.push({ type: "text", value });
    return parts;
  }
  function numericRange(at: number) {
    return (
      reference[at] === "~" &&
      /\d/.test(reference[at - 1]) &&
      /\d/.test(reference[at + 1])
    );
  }
  function restore(node: ElementContent): ElementContent[] {
    if (node.type === "text") return text(node.value);
    if (node.type !== "element") return [node];
    if (node.tagName === "code" || node.tagName === "pre") {
      offset += textContent(node).length;
      return [node];
    }
    if (
      changed &&
      node.tagName === "del" &&
      numericRange(offset) &&
      numericRange(offset + 1 + textContent(node).length)
    )
      return [...text("~"), ...node.children.flatMap(restore), ...text("~")];
    const href = node.properties.href;
    const [first, other] = node.children;
    if (
      changed &&
      node.tagName === "a" &&
      reference[offset] === "[" &&
      typeof href === "string" &&
      /^[A-Z]{2,12}$/.test(href) &&
      !other &&
      first?.type === "text"
    ) {
      return text(`[${first.value}](${href})`);
    }
    return [{ ...node, children: node.children.flatMap(restore) }];
  }
  const copy = { ...cell, children: cell.children.flatMap(restore) };
  if (markers % 2 || textContent(copy) !== reference) return;
  return copy;
}

function empty(cell: Element) {
  return cell.children.every(
    (node) => node.type === "text" && !node.value.trim(),
  );
}

function archiveWhitespace(node: ElementContent): boolean {
  if (node.type === "text") return !node.value.trim();
  return (
    node.type === "element" &&
    ["font", "span", "p", "br", "b", "strong", "i", "em"].includes(
      node.tagName,
    ) &&
    node.children.every(archiveWhitespace)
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
    return { head, body, first };
  }
  table.children = table.children.filter((node) => node !== head);
}

// GFM pads short rows on the right, even when a rowspan occupies a column
// on the left. Only copy bounded integer spans after the entire grid agrees.
// No source nodes, links, styles or event handlers enter the sanitized tree.
function matchingSpanRows(
  rendered: Element[],
  original: Element,
  strict = false,
) {
  const source = rows(original);
  if (!rendered.length || rendered.length !== source.length) return;
  const width = elements(rendered[0]).length;
  if (!width || width > 128) return;
  const until = Array<number>(width).fill(0);
  const updates: Element[][] = [];
  let hasText = false;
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
      let cell = cells[cursor++];
      if (!cell) return;
      if (strict) {
        const value = cellText(cell).replace(/\s+/g, " ").trim();
        const reference = cellText(originalCell).replace(/\s+/g, " ").trim();
        if (value !== reference) return;
        if (value) hasText = true;
        else if (
          !empty(cell) ||
          !originalCell.children.every(archiveWhitespace)
        )
          return;
      } else {
        if (colSpan > 1 && colSpan === width && cell.tagName === "td")
          cell = fullWidthCell(cell, originalCell) ?? cell;
        if (!sameText(cell, originalCell)) return;
      }
      for (let i = 0; i < colSpan; i++) {
        if (until[column] > index) return;
        until[column++] = index + rowSpan;
        if (i) {
          const padding = cells[cursor++];
          if (!padding || !empty(padding)) return;
        }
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
  if (!strict || hasText) return updates;
}

const maxArchiveTableLookahead = 8;

function matchLaterArchiveTable(
  rendered: Element[],
  originals: Element[],
  from: number,
) {
  // A layout table can disappear during HTML-to-Markdown conversion. Try
  // realigning only when we can check every remaining candidate within a
  // small bound. Even an unmerged match makes the result ambiguous.
  if (originals.length - from > maxArchiveTableLookahead) return;
  let match: { index: number; updates: Element[][] } | undefined;
  for (let index = from; index < originals.length; index++) {
    const updates = matchingSpanRows(rendered, originals[index], true);
    if (!updates) continue;
    if (match) return;
    match = { index, updates };
  }
  return match;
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

// Some two-photo layouts have a third, entirely blank column. Leave
// incomplete rows, headings and merged cells alone.
function trimPhotoPadding(table: Element) {
  const grid = rows(table);
  const cells = grid.map((row) => elements(row));
  if (
    !cells.length ||
    !cells.every(
      (row) =>
        row.length === 3 &&
        row.every(
          (c) =>
            c.tagName === "td" &&
            !c.properties.rowSpan &&
            !c.properties.colSpan,
        ) &&
        !empty(row[0]) &&
        !empty(row[1]) &&
        empty(row[2]),
    )
  )
    return;
  if (
    !cells.some((row) =>
      row
        .slice(0, 2)
        .every(
          (c) => c.children.length === 1 && elements(c, "img").length === 1,
        ),
    )
  )
    return;
  for (const [index, row] of grid.entries())
    row.children = cells[index].slice(0, 2);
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
    const inferred = normalizeHeader(table);
    const original = originals[position++];
    if (original) {
      try {
        const rendered = rows(table);
        let updates = matchingSpanRows(rendered, original);
        if (!updates) {
          const match = matchLaterArchiveTable(rendered, originals, position);
          if (match) {
            position = match.index + 1;
            // An unmerged match restores the cursor only. Keep the original
            // row children, including Markdown's whitespace between cells.
            if (
              match.updates.some(
                (cells, index) =>
                  cells.length < elements(rendered[index]).length,
              )
            )
              updates = match.updates;
          }
        }
        if (updates) {
          for (const [rowIndex, row] of rendered.entries())
            row.children = updates[rowIndex];
        }
      } catch {
        // An excessively nested source cell must not break the Markdown page.
      }
    }
    // A rowspan cannot cross from the inferred thead into the tbody.
    if (
      inferred &&
      elements(inferred.first).some(
        (cell) => Number(cell.properties.rowSpan) > 1,
      )
    ) {
      for (const cell of elements(inferred.first)) cell.tagName = "td";
      inferred.body.children.unshift(inferred.first);
      table.children = table.children.filter((node) => node !== inferred.head);
    }
    trimPhotoPadding(table);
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
