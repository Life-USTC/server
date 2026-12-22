-- @param $1:deviceCode
SELECT
  dc."id",
  dc."expiresAt",
  dc."lastPolledAt",
  dc."resources",
  dc."status",
  dc."userId",
  dc."scopes",
  c."clientId" AS "clientClientId",
  c."disabled" AS "clientDisabled",
  c."dpopBoundAccessTokens" AS "clientDpopBoundAccessTokens",
  c."grantTypes" AS "clientGrantTypes",
  c."tokenEndpointAuthMethod" AS "clientTokenEndpointAuthMethod"
FROM
  "DeviceCode" dc
  JOIN "OAuthClient" c ON c."clientId" = dc."clientId"
WHERE
  dc."deviceCode" = $1
  AND NOW() IS NOT NULL
LIMIT
  1
