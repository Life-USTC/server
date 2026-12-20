import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginatedResponse,
  type PaginationInput,
} from "@/lib/pagination";

/** Generic paginated query function for Prisma models. */
export async function paginatedQuery<TData>(
  queryFn: (skip: number, take: number) => Promise<TData[]>,
  countFn: () => Promise<number>,
  page: number,
  pageSize?: number,
): Promise<PaginatedResponse<TData>> {
  const normalized = normalizePagination({ page, pageSize });
  const [data, total] = await Promise.all([
    queryFn(normalized.skip, normalized.pageSize),
    countFn(),
  ]);

  return buildPaginatedResponse(
    data,
    normalized.page,
    normalized.pageSize,
    total,
  );
}

/** Within one read snapshot, a short page can prove its own count.
 * A transaction serializes both reads, so only issue the count if needed. */
export async function querySnapshotPage<T>(
  input: PaginationInput,
  query: (skip: number, take: number) => Promise<T[]>,
  count: () => Promise<number>,
): Promise<PaginatedResponse<T>> {
  const { page, pageSize, skip } = normalizePagination(input);
  const data = await query(skip, pageSize);
  const total =
    data.length < pageSize && (skip === 0 || data.length > 0)
      ? skip + data.length
      : await count();
  return buildPaginatedResponse(data, page, pageSize, total);
}
