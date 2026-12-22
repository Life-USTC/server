-- @param $1:denied
-- @param $2:id
-- @param $3:pending
-- @param $4:now
UPDATE "DeviceCode"
SET
  "status" = $1
WHERE
  "id" = $2
  AND "status" = $3
  AND "expiresAt" > $4
  AND "resources" IS NOT NULL
  AND "scopes" IS NOT NULL
  AND EXISTS (
    SELECT
      1
    FROM
      "OAuthClient"
    WHERE
      "OAuthClient"."clientId" = "DeviceCode"."clientId"
      AND "OAuthClient"."disabled" = FALSE
  )
RETURNING
  "id"
