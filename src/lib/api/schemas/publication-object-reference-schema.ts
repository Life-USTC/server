import { z } from "zod";

export const publicationHashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const publicationObjectReferenceSchema = z.strictObject({
  kind: z.enum(["body_html", "body_markdown", "media", "asset", "raw_page"]),
  sha256: publicationHashSchema,
});
