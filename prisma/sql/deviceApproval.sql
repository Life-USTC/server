-- @param $1:userCode
SELECT
  dc."userCode",
  dc."resources",
  dc."scopes",
  dc."status",
  dc."expiresAt",
  c."clientId" AS "clientClientId",
  c."disabled" AS "clientDisabled",
  c."name" AS "clientName"
FROM
  "DeviceCode" dc
  JOIN "OAuthClient" c ON c."clientId" = dc."clientId"
WHERE
  dc."userCode" = $1
  AND NOW() IS NOT NULL
LIMIT
  1
