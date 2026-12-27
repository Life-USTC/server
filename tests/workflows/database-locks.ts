import { expect } from "@playwright/test";
import type { Client } from "pg";

/** Wait for a request directly blocked by the transaction on this connection. */
export async function expectBlockedQuery(db: Client, lockType?: "advisory") {
  await expect
    .poll(async () => {
      const { rows } = await db.query<{ waiting: boolean }>(
        `SELECT EXISTS(
          SELECT FROM pg_locks WHERE NOT granted
            AND ($1::text IS NULL OR locktype = $1)
            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
        ) AS waiting`,
        [lockType ?? null],
      );
      return rows[0].waiting;
    })
    .toBe(true);
}

/** Include requests queued behind another waiter on this connection. */
export async function expectQueueLength(db: Client, length: number) {
  await expect
    .poll(async () => {
      const { rows } = await db.query<{ waiting: number }>(
        `WITH RECURSIVE queue(pid) AS (
          SELECT pg_backend_pid()
          UNION
          SELECT l.pid FROM queue q JOIN pg_locks l
            ON q.pid = ANY(pg_blocking_pids(l.pid))
          WHERE NOT l.granted
        ) SELECT count(*)::int - 1 AS waiting FROM queue`,
      );
      return rows[0].waiting;
    })
    .toBe(length);
}
