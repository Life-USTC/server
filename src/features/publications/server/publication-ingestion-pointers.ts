import { Prisma } from "@/generated/prisma/client";

export type PendingPublicationPointers = Map<
  string,
  { revisionId: string; updatedAt: Date; observedAgainAt?: Date }
>;

/** Apply initial and independent existing revision pointers together. */
export async function flushPublicationPointers(
  tx: Prisma.TransactionClient,
  pointers: PendingPublicationPointers,
) {
  if (pointers.size === 0) return;
  const observations: Prisma.Sql[] = [];
  for (const [publicationId, { revisionId, observedAgainAt }] of pointers) {
    if (observedAgainAt)
      observations.push(
        Prisma.sql`(${publicationId}::text, ${revisionId}::text, ${observedAgainAt}::timestamp)`,
      );
  }
  if (observations.length) {
    const touched = await tx.$executeRaw(Prisma.sql`
      UPDATE "PublicationRevision" AS revision
      SET "observedAt" = pending.observed_at
      FROM (VALUES ${Prisma.join(observations)}) AS pending(publication_id, revision_id, observed_at)
      WHERE revision.id = pending.revision_id AND revision."publicationId" = pending.publication_id
        AND revision."observedAt" < pending.observed_at
    `);
    if (touched !== observations.length)
      throw new Error("Not all publication revisions were observed again");
  }
  const values = [...pointers].map(
    ([publicationId, { revisionId, updatedAt }]) =>
      Prisma.sql`(${publicationId}::text, ${revisionId}::text, ${updatedAt}::timestamp)`,
  );
  // Raw SQL does not apply Prisma's @updatedAt. Use each item's captured time,
  // not the flush time, so later items do not move an earlier row's timestamp.
  const count = await tx.$executeRaw(Prisma.sql`
    UPDATE "Publication" AS publication
    SET "currentRevisionId" = revision.id,
        title = CASE WHEN revision."isTombstone" THEN publication.title ELSE revision.title END,
        summary = CASE WHEN revision."isTombstone" THEN publication.summary ELSE revision.summary END,
        "publishedAt" = CASE WHEN revision."isTombstone" THEN publication."publishedAt" ELSE revision."publishedAt" END,
        "publicationType" = CASE WHEN revision."isTombstone" THEN publication."publicationType" ELSE revision."publicationType" END,
        "deletedAt" = CASE WHEN revision."isTombstone" THEN revision."observedAt" END,
        "lastSeenAt" = greatest(publication."lastSeenAt", revision."observedAt"),
        "updatedAt" = pending.updated_at
    FROM (VALUES ${Prisma.join(values)}) AS pending(publication_id, revision_id, updated_at)
    JOIN "PublicationRevision" AS revision
      ON revision.id = pending.revision_id AND revision."publicationId" = pending.publication_id
    WHERE publication.id = pending.publication_id
  `);
  if (count !== pointers.size) {
    throw new Error("Not all publication revision pointers were written");
  }
}
