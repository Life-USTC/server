import { z } from "zod";
import {
  CATALOG_MAX_ID,
  CATALOG_MAX_PAGE,
  CATALOG_SEARCH_MAX_LENGTH,
} from "@/features/catalog/lib/catalog-list-query";
import { roomCodeSchema } from "@/features/rooms/server/room-map-schema";
import {
  canonicalYoungOrganizationSourceId,
  youngOrganizationSourceId,
} from "@/features/young/lib/young-organization-filter";
import {
  dateTimeSchema,
  paginationSchema,
} from "@/lib/api/schemas/response-schema-primitives";
import { savedItemPaths } from "../lib/saved-target";

export const savedItemType = z.enum(
  Object.keys(savedItemPaths) as (keyof typeof savedItemPaths)[],
);
export const savedItemId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^\p{Cc}/\\?#]+$/u)
  .refine((id) => id.trim() === id && id !== "." && id !== "..");
const numericId = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .refine((id) => Number(id) <= CATALOG_MAX_ID);

export const savedTarget = z
  .strictObject({ type: savedItemType, id: savedItemId })
  .transform(({ type, id }, ctx) => {
    if (type === "publication" || type === "event") return { type, id };
    if (type === "organizer") {
      if (
        youngOrganizationSourceId(id) !== null &&
        !canonicalYoungOrganizationSourceId(id)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Invalid organizer identifier",
          path: ["id"],
        });
        return z.NEVER;
      }
      return { type, id };
    }
    const result = (
      type === "room" ? roomCodeSchema.pipe(z.string().max(64)) : numericId
    ).safeParse(id);
    if (!result.success) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid saved item identifier",
        path: ["id"],
      });
      return z.NEVER;
    }
    return { type, id: result.data };
  });

export const savedItemFilters = {
  type: savedItemType.optional(),
  search: z
    .string()
    .trim()
    .max(CATALOG_SEARCH_MAX_LENGTH)
    .refine((s) => !s.includes("\0"))
    .optional(),
};
export const savedItemQuery = z.strictObject({
  ...savedItemFilters,
  page: z.number().int().min(1).max(CATALOG_MAX_PAGE).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});
export const savedItemSearchParams = z
  .strictObject({
    ...savedItemFilters,
    page: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .optional(),
    pageSize: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .optional(),
  })
  .pipe(savedItemQuery);
export type SavedItemQuery = z.infer<typeof savedItemQuery>;
export const savedItemStateSchema = z.strictObject({
  type: savedItemType,
  id: z.string(),
  saved: z.boolean(),
});
export const savedItemPageSchema = z.strictObject({
  data: z.array(
    z.strictObject({
      type: savedItemType,
      id: z.string(),
      title: z.string(),
      subtitle: z.string().nullable(),
      path: z.string(),
      savedAt: dateTimeSchema,
    }),
  ),
  pagination: paginationSchema,
});
