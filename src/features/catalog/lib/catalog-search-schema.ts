import * as z from "zod";
import {
  CATALOG_SEARCH_MAX_LENGTH,
  CATALOG_SEARCH_MIN_LENGTH,
} from "./catalog-list-query";

export const catalogSearchSchema = z
  .string()
  .trim()
  .refine((value) => value.length >= CATALOG_SEARCH_MIN_LENGTH, {
    message: `search must contain at least ${CATALOG_SEARCH_MIN_LENGTH} UTF-16 code units`,
  })
  .refine((value) => value.length <= CATALOG_SEARCH_MAX_LENGTH, {
    message: `search must not exceed ${CATALOG_SEARCH_MAX_LENGTH} UTF-16 code units`,
  })
  .describe(
    `Search text, trimmed before validation; ${CATALOG_SEARCH_MIN_LENGTH}–${CATALOG_SEARCH_MAX_LENGTH} UTF-16 code units.`,
  );
