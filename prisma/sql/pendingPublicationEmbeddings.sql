-- @param $1:batchSize
SELECT
  cr.id,
  concat_ws(
    E'\n',
    left(p.title, 160),
    left(
      coalesce(nullif(trim(cr."bodyText"), ''), p.summary),
      320
    )
  ) AS text
FROM
  "PublicationAnalysis" a
  JOIN "Publication" p ON p."currentRevisionId" = a."revisionId"
  JOIN "PublicationRevision" cr ON cr.id = a."revisionId"
WHERE
  a."embeddingVersion" IS NULL
  AND p."deletedAt" IS NULL
  AND p."publicationType" IN ('news', 'notice')
  AND NOT cr."isTombstone"
  AND cr."publicationType" IN ('news', 'notice')
  AND (
    nullif(trim(p.title), '') IS NOT NULL
    OR nullif(trim(p.summary), '') IS NOT NULL
    OR nullif(trim(cr."bodyText"), '') IS NOT NULL
  )
ORDER BY
  a."revisionId" DESC
LIMIT
  $1
