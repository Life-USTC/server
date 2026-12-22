-- @param $1:clientId
-- @param $2:userId
-- @param $3:grantId?
-- @param $4:scopes
-- @param $5:requireGrantBinding
-- @param $6:replayTombstoneScope
SELECT
  c."skipConsent" IS TRUE AS trusted,
  CASE
    WHEN c."skipConsent" IS NOT TRUE THEN consent."id"
  END AS id,
  CASE
    WHEN c."skipConsent" IS NOT TRUE THEN consent."grantId"
  END AS "grantId"
FROM
  "OAuthClient" c
  LEFT JOIN "OAuthConsent" consent ON c."skipConsent" IS NOT TRUE
  AND consent."clientId" = c."clientId"
  AND consent."userId" = $2
  AND (
    $3::text IS NULL
    OR consent."grantId" = $3
  )
  AND (
    cardinality($4::TEXT[]) = 0
    OR consent."scopes" @> $4::TEXT[]
  )
WHERE
  c."clientId" = $1
  AND NOT c."disabled"
  AND CASE
    WHEN c."skipConsent" IS TRUE THEN EXISTS (
      SELECT
        1
      FROM
        "User" u
      WHERE
        u."id" = $2
    )
    AND NOT EXISTS (
      SELECT
        1
      FROM
        "OAuthRefreshToken" r
      WHERE
        r."clientId" = c."clientId"
        AND r."userId" = $2
        AND r."revoked" IS NOT NULL
        AND $6 = ANY (r."scopes")
        AND CASE
          WHEN $3::text IS NOT NULL THEN r."grantId" = $3
          OR r."referenceId" = $3
          ELSE r."grantId" IS NULL
          AND r."referenceId" IS NULL
        END
    )
    ELSE (
      NOT $5::boolean
      OR $3::text IS NOT NULL
    )
    AND consent."id" IS NOT NULL
  END
