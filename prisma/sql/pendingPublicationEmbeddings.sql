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
  JOIN LATERAL (
    SELECT
      p.title,
      p.summary,
      p."currentRevisionId"
    FROM
      "Publication" p
    WHERE
      p."currentRevisionId" = a."revisionId"
      AND p."deletedAt" IS NULL
      AND p."publicationType" IN ('news', 'notice')
    LIMIT
      1
  ) p ON TRUE
  JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
WHERE
  a."embeddingVersion" IS NULL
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
  32
