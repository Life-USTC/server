-- @param $1:userCode
SELECT
  dc."id",
  dc."status",
  dc."expiresAt",
  c."disabled" AS "clientDisabled"
FROM
  "DeviceCode" dc
  JOIN "OAuthClient" c ON c."clientId" = dc."clientId"
WHERE
  dc."userCode" = $1
  AND dc."resources" IS NOT NULL
  AND dc."scopes" IS NOT NULL
  AND NOW() IS NOT NULL
LIMIT
  1
