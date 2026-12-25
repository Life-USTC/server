import type { Element, ElementContent, Root, RootContent } from "hast";
import { EXIT, SKIP, visit } from "unist-util-visit";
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
  originals: ArchivedTable[],
  from: number,
) {
  // A layout table can disappear during HTML-to-Markdown conversion. Try
  // realigning only when we can check every remaining candidate within a
  // small bound. Even an unmerged match makes the result ambiguous.
  if (originals.length - from > maxArchiveTableLookahead) return;
  let match: { index: number; updates: Element[][] } | undefined;
  for (let index = from; index < originals.length; index++) {
    const updates = matchingSpanRows(rendered, originals[index].table, true);
    if (!updates) continue;
    if (match) return;
    match = { index, updates };
  }
  return match;
}

type ArchivedTable = { table: Element; detachedBody?: Element };
type ArchivePosition = { parent: Root | Element; index: number };

const layoutWrappers = new Set([
  "div",
  "font",
  "span",
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
]);

function layoutWhitespace(node: RootContent): boolean {
  return (
    node.type === "comment" ||
    (node.type === "text" && !node.value.trim()) ||
    (node.type === "element" &&
      layoutWrappers.has(node.tagName) &&
      node.children.every(layoutWhitespace))
  );
}

function archivePath(table: Element, positions: Map<Element, ArchivePosition>) {
  const path: ArchivePosition[] = [];
  let position = positions.get(table);
  while (position) {
    path.push(position);
    position =
      position.parent.type === "element"
        ? positions.get(position.parent)
        : undefined;
  }
  return path.reverse();
}

function markedHeading(cells: Element[], path: ArchivePosition[]) {
  if (cells.every((cell) => cell.tagName === "th")) return true;
  if (cells.some((cell) => cell.tagName !== "td")) return false;
  // Legacy Office exports can wrap the whole detached heading in bold.
  for (const { parent, index } of path.slice().reverse()) {
    if (
      parent.type !== "element" ||
      !layoutWrappers.has(parent.tagName) ||
      !parent.children.every(
        (node, offset) => offset === index || layoutWhitespace(node),
      )
    )
      return false;
    if (parent.tagName === "strong" || parent.tagName === "b") return true;
  }
  return false;
}

function adjacentArchiveTables(
  left: ArchivePosition[],
  right: ArchivePosition[],
) {
  const split = left.findIndex(
    ({ parent, index }, depth) =>
      parent === right[depth]?.parent && index !== right[depth].index,
  );
  if (split < 0) return false;
  const { parent, index } = left[split];
  const next = right[split].index;
  return (
    index < next &&
    parent.children.slice(index + 1, next).every(layoutWhitespace) &&
    left
      .slice(split + 1)
      .every(
        ({ parent, index }) =>
          parent.type === "element" &&
          layoutWrappers.has(parent.tagName) &&
          parent.children.slice(index + 1).every(layoutWhitespace),
      ) &&
    right
      .slice(split + 1)
      .every(
        ({ parent, index }) =>
          parent.type === "element" &&
          layoutWrappers.has(parent.tagName) &&
          parent.children.slice(0, index).every(layoutWhitespace),
      )
  );
}

function columns(table: Element) {
  // The parser can insert an empty colgroup around a malformed closing tag.
  const [group, extra] = elements(table, "colgroup").filter(
    (group) => elements(group).length || Object.keys(group.properties).length,
  );
  if (!group || extra || group.properties.span !== undefined) return;
  const cols = elements(group);
  if (
    cols.every(
      ({ tagName, properties: { width, span } }) =>
        tagName === "col" &&
        (span === undefined || span === 1) &&
        typeof width === "number" &&
        Number.isSafeInteger(width) &&
        width > 0,
    )
  )
    return cols;
}

function isDetachedHeader(
  heading: Element,
  body: Element,
  positions: Map<Element, ArchivePosition>,
) {
  const [row, extra] = rows(heading);
  const dataRows = rows(body);
  if (
    !row ||
    extra ||
    elements(body, "thead").length ||
    elements(body, "tbody").length !== 1 ||
    dataRows.length < 2 ||
    dataRows.some((entry) =>
      elements(entry).some((cell) => cell.tagName !== "td"),
    )
  )
    return false;
  if (
    ![heading, body].every((table) =>
      elements(table).every(
        ({ tagName }) =>
          tagName === "colgroup" || tagName === "tbody" || tagName === "thead",
      ),
    )
  )
    return false;
  const cells = elements(row);
  const left = columns(heading);
  const right = columns(body);
  if (
    !left ||
    !right ||
    cells.length < 2 ||
    cells.length !== left.length ||
    left.length !== right.length ||
    heading.properties.width !== body.properties.width ||
    heading.properties.style !== body.properties.style ||
    !left.every(
      ({ properties }, i) =>
        properties.width === right[i].properties.width &&
        properties.style === right[i].properties.style,
    )
  )
    return false;
  const headingPath = archivePath(heading, positions);
  return (
    markedHeading(cells, headingPath) &&
    adjacentArchiveTables(headingPath, archivePath(body, positions))
  );
}

export function archivedTables(archive: Root) {
  const originals: ArchivedTable[] = [];
  const positions = new Map<Element, ArchivePosition>();
  visit(archive, "element", (node, index, parent) => {
    if (parent && index !== undefined) positions.set(node, { parent, index });
    if (node.tagName === "table") {
      const previous = originals.at(-1);
      if (previous && isDetachedHeader(previous.table, node, positions))
        previous.detachedBody = node;
      originals.push({ table: node });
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

type DetachedHeader = ArchivePosition & {
  head: Element;
  originalBody: Element;
  width: number;
};

function plainText(node: ElementContent, allowBreaks = false): boolean {
  return (
    node.type === "text" ||
    (node.type === "element" &&
      ((allowBreaks && node.tagName === "br") ||
        ((node.tagName === "strong" || node.tagName === "em") &&
          node.children.every((child) => plainText(child, allowBreaks)))))
  );
}

function compactTable(table: Element, width: number) {
  return (
    width <= 5 &&
    rows(table).every((row) =>
      elements(row).every(
        (cell) =>
          cellText(cell).trim().length <= 8 &&
          cell.children.every((child) => plainText(child)),
      ),
    )
  );
}

function estimatedTextWidth(text: string) {
  // Estimate text widths in tenths of an em.
  let width = 0;
  for (const char of text) width += char.charCodeAt(0) <= 255 ? 6 : 10;
  return width;
}

function markTextColumns(table: Element) {
  const grid = rows(table).map((row) => elements(row));
  const [first] = grid;
  if (
    !first ||
    grid.length < 3 ||
    first.length < 4 ||
    first.length > 6 ||
    elements(table, "colgroup").length
  )
    return false;

  const description = first.length - 1;
  const longest = first.slice(0, description).map(() => 0);
  let descriptions = 0;
  for (const row of grid) {
    if (row.length !== first.length) return false;
    for (const [index, cell] of row.entries()) {
      if (
        (cell.tagName !== "th" && cell.tagName !== "td") ||
        cell.properties.rowSpan ||
        cell.properties.colSpan ||
        cell.properties.style ||
        !cell.children.every((child) => plainText(child, true))
      )
        return false;
      const text = cellText(cell).trim();
      const width = estimatedTextWidth(text);
      if (index < description) {
        if (width > 130) return false;
        longest[index] = Math.max(longest[index], width);
      } else if (
        width >= 240 &&
        /\p{Script=Han}{4}|(?:\p{L}{2,}\s+){3}\p{L}{2,}/u.test(text)
      ) {
        descriptions++;
      }
    }
  }
  if (descriptions < 2) return false;

  // Budget around three lines of text per short column at narrow widths.
  const widths = longest.map((width) => Math.max(3, Math.ceil(width / 30) + 1));
  if (widths.reduce((sum, width) => sum + width, 0) > 18) return false;
  for (const [index, width] of widths.entries()) {
    first[index].properties.style =
      `--publication-text-column-width: ${width}em`;
  }
  return true;
}

function descriptionInline(node: ElementContent): boolean {
  return (
    node.type === "text" ||
    (node.type === "element" &&
      ["a", "br", "strong", "em"].includes(node.tagName) &&
      node.children.every(descriptionInline))
  );
}

function shortLabelsWithDescription(grid: Element[][]) {
  if (grid.length !== 2 || grid.some((row) => row.length !== 2)) return false;
  return (
    grid.every(([label, value]) => {
      const name = cellText(label).trim();
      return (
        estimatedTextWidth(name) <= 72 &&
        /^\p{L}[\p{L}\p{M} :：.-]*$/u.test(name) &&
        label.children.every((child) => plainText(child)) &&
        !label.properties.colSpan &&
        !value.properties.colSpan &&
        value.children.every(descriptionInline)
      );
    }) &&
    grid.some(([, value]) => {
      const description = cellText(value).trim();
      return (
        description.length >= 220 &&
        /\p{Script=Han}{4}|(?:\p{L}{2,}\s+){3}\p{L}{2,}/u.test(description)
      );
    })
  );
}

function shortMatrix(grid: Element[][]) {
  const width = grid.reduce((maximum, row) => Math.max(maximum, row.length), 0);
  if (width < 7 || width > 12) return false;
  return grid.every((row) => {
    let columns = 0;
    for (const cell of row) {
      const span = Number(cell.properties.colSpan ?? 1);
      const value = cellText(cell).trim();
      if (
        !Number.isInteger(span) ||
        span < 1 ||
        span > width ||
        value.length > 8 ||
        /\p{Nd}{5}/u.test(value) ||
        !cell.children.every((child) => plainText(child, true))
      )
        return false;
      columns += span;
    }
    return columns === width;
  });
}

function plainTableLayout(table: Element) {
  if (elements(table, "colgroup").length) return;
  const grid = rows(table).map((row) => elements(row));
  if (
    grid.length < 2 ||
    grid.some((row) =>
      row.some(
        (cell) =>
          !["td", "th"].includes(cell.tagName) ||
          cell.properties.rowSpan ||
          cell.properties.style,
      ),
    )
  )
    return;
  if (shortLabelsWithDescription(grid)) return "publication-table-short-labels";
  if (shortMatrix(grid)) return "publication-table-short-matrix";
}

function compactMergedForm(grid: Element[][]) {
  if (!grid.some((row) => row.length >= 6)) return false;
  const cells = grid.flat();
  return (
    cells.filter((cell) => Number(cell.properties.colSpan) > 1).length * 2 >
      cells.length && cells.filter(empty).length * 4 >= cells.length
  );
}

function markOutlineColumns(grid: Element[][]) {
  const leading: Element[][] = [[], []];
  const until = [0, 0];
  for (const [index, row] of grid.entries()) {
    let column = 0;
    for (const cell of row) {
      while (until[column] > index) column++;
      if (column >= leading.length) break;
      const rows = Number(cell.properties.rowSpan ?? 1);
      const columns = Number(cell.properties.colSpan ?? 1);
      if (columns === 1) {
        const text = cellText(cell).trim();
        if (
          !empty(cell) &&
          (rows > 1 ||
            !/^[\p{L}\p{N}]$/u.test(text) ||
            !cell.children.every((child) => child.type === "text"))
        )
          return false;
        leading[column].push(cell);
      }
      for (let i = column; i < Math.min(column + columns, leading.length); i++)
        until[i] = index + rows;
      column += columns;
    }
  }
  if (
    !leading.every((column) =>
      column.some((cell) => Number(cell.properties.rowSpan) > 1 && empty(cell)),
    )
  )
    return false;
  for (const [index, column] of leading.entries()) {
    for (const cell of column)
      cell.properties.dataPublicationTableIndent =
        index === 0 ? "outer" : "inner";
  }
  return true;
}

function markGroupedRoster(table: Element, grid: Element[][]) {
  const [heading, first, ...rest] = grid;
  const sections = elements(table);
  const [head, body] = sections;
  if (
    sections.length !== 2 ||
    head?.tagName !== "thead" ||
    body?.tagName !== "tbody" ||
    elements(head, "tr").length !== 1 ||
    heading.length !== 6 ||
    !heading.every((cell) => cell.tagName === "th" && cellText(cell).trim()) ||
    !first ||
    first.length !== 6 ||
    rest.length < 7 ||
    elements(body, "tr").length !== rest.length + 1
  )
    return false;
  const [group, ...firstValues] = first;
  if (
    !cellText(group).trim() ||
    Number(group.properties.rowSpan) !== rest.length + 1 ||
    rest.some((row) => row.length !== 5) ||
    grid.some((row, index) =>
      row.some(
        (cell) =>
          (index > 0 && cell.tagName !== "td") ||
          cell.properties.colSpan ||
          (cell !== group && cell.properties.rowSpan),
      ),
    )
  )
    return false;

  const shortColumns = firstValues
    .map((cell, index) => [
      heading[index + 1],
      cell,
      ...rest.map((row) => row[index]),
    ])
    .filter((column) =>
      column.every((cell) => {
        const value = cellText(cell).trim();
        return (
          value &&
          estimatedTextWidth(value) <= 30 &&
          !/\p{Nd}{5}/u.test(value) &&
          cell.children.every((child) => plainText(child))
        );
      }),
    );
  if (shortColumns.length < 2 || shortColumns.length === firstValues.length)
    return false;
  for (const column of shortColumns) {
    for (const cell of column) cell.properties.dataPublicationShortColumn = "";
  }
  return true;
}

function mergedTableLayout(table: Element, grid: Element[][], width: number) {
  if (
    (width !== 4 && width !== 6 && width < 8) ||
    elements(table, "colgroup").length ||
    !grid.every((row) =>
      row.every(
        (cell) =>
          (cell.tagName === "th" || cell.tagName === "td") &&
          !cell.properties.style &&
          cell.children.every((child) => plainText(child, true)),
      ),
    )
  )
    return;
  if (width === 4 && markOutlineColumns(grid))
    return "publication-table-outline";
  if (width === 6 && markGroupedRoster(table, grid))
    return "publication-table-grouped-roster";
  if (width >= 8 && compactMergedForm(grid))
    return "publication-table-merged-form";
}

function markMergedUrlCells(table: Element) {
  const grid = rows(table).map((row) => elements(row));
  if (!grid.some((row) => row.length >= 4)) return;
  const longUrlCells = grid.flat().filter((cell) => {
    if (!(Number(cell.properties.rowSpan) > 1)) return false;
    const [link, other] = elements(cell, "a");
    if (!link || other) return false;
    const href = link.properties.href;
    const [label] = link.children;
    return (
      typeof href === "string" &&
      href.length >= 64 &&
      /^https?:\/\//i.test(href) &&
      link.children.length === 1 &&
      label?.type === "text" &&
      label.value === href
    );
  });
  if (!longUrlCells.length) return;
  let mixedMedia = false;
  visit(table, "element", (node) => {
    if (
      node !== table &&
      ["img", "svg", "video", "audio", "table"].includes(node.tagName)
    ) {
      mixedMedia = true;
      return EXIT;
    }
  });
  if (mixedMedia) return;
  for (const cell of longUrlCells) {
    const classes = cell.properties.className;
    cell.properties.className = [
      ...(Array.isArray(classes) ? classes : []),
      "publication-table-url-cell",
    ];
  }
}

export function formatPublicationTables(
  tree: Root,
  originals: ArchivedTable[],
) {
  let position = 0;
  let pending: DetachedHeader | undefined;
  visit(tree, "element", (table, index, parent) => {
    if (table.tagName !== "table" || !parent || index === undefined) return;
    const previous = pending;
    pending = undefined;
    const inferred = normalizeHeader(table);
    const original = originals[position++];
    let joined: DetachedHeader | undefined;
    let verifiedGrid: { rows: Element[][]; width: number } | undefined;
    if (original) {
      try {
        const rendered = rows(table);
        const [head] = elements(table, "thead");
        const cells = rendered[0] ? elements(rendered[0]) : [];
        const originalBody = original.detachedBody;
        const adjacentBody =
          previous?.originalBody === original.table &&
          previous.parent === parent &&
          previous.width === cells.length &&
          !head &&
          parent.children
            .slice(previous.index + 1, index)
            .every(layoutWhitespace);
        const detachedHeading =
          originalBody &&
          head &&
          rendered.length === 1 &&
          cells.every((cell) => cell.tagName === "th" && cellText(cell).trim());
        let updates =
          adjacentBody || detachedHeading
            ? matchingSpanRows(rendered, original.table, true)
            : undefined;
        if (updates && adjacentBody) joined = previous;
        if (
          updates &&
          detachedHeading &&
          updates[0].length === cells.length &&
          updates[0].every(
            (cell) => !cell.properties.rowSpan && !cell.properties.colSpan,
          )
        ) {
          pending = {
            head,
            parent,
            index,
            originalBody,
            width: cells.length,
          };
        }
        updates ??= matchingSpanRows(rendered, original.table);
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
          if (updates.some((row) => row.length < cells.length))
            verifiedGrid = { rows: updates, width: cells.length };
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
    if (!joined) trimPhotoPadding(table);
    const blocks = layoutBlocks(table);
    if (blocks) {
      parent.children.splice(index, 1, ...blocks);
      return [SKIP, index + blocks.length];
    }
    if (joined) {
      for (const row of elements(joined.head, "tr")) {
        for (const cell of elements(row, "th")) cell.properties.scope = "col";
      }
      table.children.unshift(joined.head);
    }
    const compact = joined && compactTable(table, joined.width);
    if (!compact) markMergedUrlCells(table);
    const className = ["publication-table"];
    if (compact) className.push("publication-table-compact");
    else if (!joined) {
      const layout = markTextColumns(table)
        ? "publication-table-text-columns"
        : (plainTableLayout(table) ??
          (verifiedGrid &&
            mergedTableLayout(table, verifiedGrid.rows, verifiedGrid.width)));
      if (layout) className.push(layout);
    }
    const wrapper: Element = {
      type: "element",
      tagName: "div",
      properties: { className },
      children: [table],
    };
    if (joined) {
      parent.children[joined.index] = wrapper;
      parent.children.splice(index, 1);
      return [SKIP, index];
    }
    parent.children[index] = wrapper;
    return SKIP;
  });
}
