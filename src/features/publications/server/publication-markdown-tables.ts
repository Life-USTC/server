import type { ElementContent } from "hast";
import type {
  Paragraph,
  PhrasingContent,
  Root,
  Table,
  TableCell,
  TableRow,
} from "mdast";
import { SKIP, visit } from "unist-util-visit";

type Group = { width: number; lines: TableCell[][] };
const empty = (cell: TableCell) => !cell.children.length;
function divider(cell: TableCell) {
  const [first] = cell.children;
  return (
    cell.children.length === 1 && first.type === "text" && first.value === "---"
  );
}

// markdownify flattens nested tables into a single outer row. Their synthetic
// headers survive as "| | --- | ... | --- | |". Work with parsed nodes so that
// escapes, links, code and the normal sanitization pipeline stay intact.
function groups(cells: TableCell[]) {
  const result: Group[] = [{ width: 0, lines: [] }];
  for (let i = 0; i < cells.length; ) {
    if (empty(cells[i])) {
      i++;
      continue;
    }
    const start = i;
    while (i < cells.length && !empty(cells[i])) i++;
    const line = cells.slice(start, i);
    if (
      start >= 2 &&
      empty(cells[start - 2]) &&
      i < cells.length &&
      line.every(divider)
    ) {
      result.push({ width: line.length, lines: [] });
    } else {
      result[result.length - 1].lines.push(line);
    }
  }
  return result;
}

function inline(cells: TableCell[]) {
  const children: PhrasingContent[] = [];
  for (const [index, cell] of cells.entries()) {
    if (index) children.push({ type: "text", value: " | " });
    for (const child of cell.children) children.push(child);
  }
  return children;
}

// A full-width indent or a paragraph break inside a layout cell survives
// conversion as spaces. Split prose only, leaving inline code and links alone.
export function layoutLines<T extends PhrasingContent | ElementContent>(
  content: T[],
) {
  const result: T[][] = [];
  let children: T[] = [];
  for (const child of content) {
    if (child.type !== "text") {
      children.push(child);
      continue;
    }
    for (const [i, value] of child.value.split(/ +　{2}| {4,}/).entries()) {
      if (i && children.length) {
        result.push(children);
        children = [];
      }
      if (value) children.push({ ...child, value });
    }
  }
  if (children.length) result.push(children);
  return result;
}

function blocks(rows: Group[][]) {
  const result: (Paragraph | Table)[] = [];
  for (const row of rows) {
    for (const { width, lines } of row) {
      for (let i = 0; i < lines.length; ) {
        const start = i++;
        // Only rebuild consecutive complete rows. Never pad one very wide
        // record to the height of an entire document.
        if (width >= 2 && width <= 128 && lines[start].length === width) {
          while (lines[i]?.length === width) i++;
        }
        if (i - start > 1) {
          result.push({
            type: "table",
            align: Array(width).fill(null),
            children: [
              {
                type: "tableRow",
                children: lines[start].map(() => ({
                  type: "tableCell",
                  children: [],
                })),
              },
              ...lines
                .slice(start, i)
                .map((children) => ({ type: "tableRow" as const, children })),
            ],
          });
          continue;
        }
        for (const children of layoutLines(inline(lines[start])))
          result.push({ type: "paragraph", children });
      }
    }
  }
  return result;
}

export function remarkPublicationTables() {
  return (tree: Root) => {
    visit(tree, "table", (table, index, parent) => {
      if (!parent || index === undefined) return;
      const [head, ...rows] = table.children;
      const width = head.children.length;
      const overflowing = (row: TableRow) =>
        row.children.slice(width).some((cell) => !empty(cell));
      if (!width || !rows.some(overflowing)) return;
      const parsed = rows.map((row) => groups(row.children));
      if (
        head.children.every(empty) &&
        parsed.some((groups, i) => groups.length > 1 && overflowing(rows[i]))
      ) {
        const recovered = blocks(parsed);
        if (recovered.length && recovered.length <= 4096) {
          parent.children.splice(index, 1, ...recovered);
          return [SKIP, index + recovered.length];
        }
      }
      for (const [i, row] of rows.entries()) {
        if (!overflowing(row)) continue;
        const [prefix, ...columns] = parsed[i];
        if (!prefix.lines.length && columns.length === width) {
          // One nested agenda per named day. Keep each under its own heading.
          row.children = columns.map(({ lines }) => ({
            type: "tableCell",
            children: lines.flatMap((line, n) =>
              n ? [{ type: "break" as const }, ...inline(line)] : inline(line),
            ),
          }));
        } else {
          // GFM otherwise drops every extra cell, including links after a
          // literal pipe in the source. Preserve the text in reading order.
          const rest = row.children.splice(width - 1);
          row.children.push({ type: "tableCell", children: inline(rest) });
        }
      }
      return SKIP;
    });
  };
}
