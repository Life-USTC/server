-- @param $1:after
-- @param $2:take
SELECT
  image.id,
  image.url
FROM
  "PublicationImageSource" image
WHERE
  image.id > $1
  AND (
    SELECT
      TRUE
    FROM
      "PublicationRevisionImageSource" ref
      JOIN "PublicationRevision" revision ON revision.id = ref."revisionId"
      JOIN "Publication" publication ON publication.id = revision."publicationId"
      AND publication."currentRevisionId" = revision.id
    WHERE
      ref."imageSourceId" = image.id
      AND NOT revision."isTombstone"
      AND publication."deletedAt" IS NULL
      AND revision."publicationType" IN ('news', 'notice')
      AND publication."publicationType" IN ('news', 'notice')
    LIMIT
      1
  )
ORDER BY
  image.id
LIMIT
  $2
