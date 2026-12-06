import type { AppLocale } from "@/i18n/config";
import { catalogTableApiFilters } from "../lib/catalog-advanced-filters";
import type { CatalogTableKind } from "./catalog-table-query";
import {
  type CatalogExactPage,
  type CatalogWindowPage,
  orderCatalogRows,
  readCatalogTableIds,
} from "./catalog-table-read-model";

type Input = {
  filters: object;
  locale: AppLocale;
  pagination: { page: number; pageSize: number };
};
export function readAdvancedCatalogPage<T extends { id: number }>(
  kind: CatalogTableKind,
  input: Input,
  readRows: (ids: number[]) => Promise<T[]>,
  window?: false,
): Promise<{ data: T[]; pagination: CatalogExactPage }>;
export function readAdvancedCatalogPage<T extends { id: number }>(
  kind: CatalogTableKind,
  input: Input,
  readRows: (ids: number[]) => Promise<T[]>,
  window: boolean,
): Promise<{ data: T[]; pagination: CatalogExactPage | CatalogWindowPage }>;
export async function readAdvancedCatalogPage<T extends { id: number }>(
  kind: CatalogTableKind,
  input: Input,
  readRows: (ids: number[]) => Promise<T[]>,
  window = false,
) {
  const page = await readCatalogTableIds(
    kind,
    { ...input, filters: catalogTableApiFilters(input.filters) },
    window,
  );
  const rows = page.ids.length ? await readRows(page.ids) : [];
  return {
    data: orderCatalogRows(page.ids, rows),
    pagination: page.pagination,
  };
}
