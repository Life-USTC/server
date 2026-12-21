-- @param $1:userId
-- @param $2:since
WITH
  contribution_days AS (
    SELECT
      comment_stats."date",
      comment_stats."count"
    FROM
      public.get_public_profile_comment_contribution_days ($1, $2) AS comment_stats
    UNION ALL
    SELECT
      to_char(
        (upload_stats."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai',
        'YYYY-MM-DD'
      ) AS "date",
      COUNT(*)::bigint AS "count"
    FROM
      public.get_public_profile_upload_stats ($1, $2) AS upload_stats
    WHERE
      upload_stats."createdAt" IS NOT NULL
    GROUP BY
      1
    UNION ALL
    SELECT
      to_char(
        (homework."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai',
        'YYYY-MM-DD'
      ) AS "date",
      COUNT(*)::bigint AS "count"
    FROM
      "Homework" AS homework
    WHERE
      homework."createdById" = $1
      AND homework."createdAt" >= $2
      AND homework."deletedAt" IS NULL
    GROUP BY
      1
  )
SELECT
  "date",
  SUM("count")::bigint AS "count"
FROM
  contribution_days
GROUP BY
  "date"
ORDER BY
  "date"
