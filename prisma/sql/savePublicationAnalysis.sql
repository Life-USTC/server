-- @param {String} $1:items
-- @param $2:version
WITH
  input AS MATERIALIZED (
    SELECT
      a.*
    FROM
      jsonb_to_recordset($1::jsonb) AS a (
        "revisionId" text,
        "publicationType" "PublicationType",
        topics TEXT[],
        "keywordText" text
      )
      JOIN "Publication" p ON p."currentRevisionId" = a."revisionId"
    WHERE
      p."deletedAt" IS NULL
      AND p."publicationType" IN ('news', 'notice')
  ),
  saved AS (
    INSERT INTO
      "PublicationAnalysis" AS existing ("revisionId", version, topics, "keywordText")
    SELECT
      "revisionId",
      $2,
      topics,
      "keywordText"
    FROM
      input
    ON CONFLICT ("revisionId") DO UPDATE
    SET
      version = excluded.version,
      topics = excluded.topics,
      "keywordText" = excluded."keywordText"
    WHERE
      existing.version <= excluded.version
    RETURNING
      "revisionId"
  ),
  restored AS (
    UPDATE "Publication" p
    SET
      "publicationType" = a."publicationType"
    FROM
      input a
      JOIN saved USING ("revisionId")
    WHERE
      p."currentRevisionId" = a."revisionId"
      AND p."deletedAt" IS NULL
      AND p."publicationType" IN ('news', 'notice')
      AND p."publicationType" <> a."publicationType"
  )
SELECT
  count(*)::int AS processed
FROM
  saved
