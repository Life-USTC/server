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
  AND NOW() IS NOT NULL
LIMIT
  1
