import { emptyDescriptionData } from "@/features/descriptions/lib/description-empty-payload";
import { querySectionPageRow } from "./section-page-query";

/** Editable descriptions and lifecycle state must stay live across core-cache hits. */
export async function loadSectionPageMutableData(jwId: number) {
  const row = (await querySectionPageRow(
    "catalog.section_mutable",
    `SELECT s."retiredAt", d."id", d."content", d."updatedAt", d."lastEditedAt",
           u."id", u."name", u."username", u."image"
    FROM "Section" s
    LEFT JOIN "Description" d ON d."sectionId" = s."id"
    LEFT JOIN "User" u ON u."id" = d."lastEditedById"
    WHERE s."jwId" = $1`,
    [jwId],
  )) as
    | [
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
      ]
    | undefined;
  const [
    retiredAt,
    id,
    content,
    updatedAt,
    lastEditedAt,
    editorId,
    name,
    username,
    image,
  ] = row ?? [];
  const description = id
    ? (
        await import("@/features/descriptions/server/description-payload")
      ).serializeDescriptionRecord({
        id,
        content,
        updatedAt,
        lastEditedAt,
        lastEditedBy: editorId
          ? {
              id: editorId,
              name: name ?? null,
              username: username ?? null,
              image: image ?? null,
            }
          : null,
      })
    : emptyDescriptionData();
  return {
    description,
    retiredAt: retiredAt ? new Date(retiredAt).toISOString() : null,
  };
}
