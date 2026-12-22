-- @param $1:approved
-- @param $2:userId
-- @param $3:id
-- @param $4:pending
-- @param $5:now
UPDATE "DeviceCode"
SET
  "status" = $1,
  "userId" = $2
WHERE
  "id" = $3
  AND "status" = $4
  AND "expiresAt" > $5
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
