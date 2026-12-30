import { expect } from "@playwright/test";
import type { Client } from "pg";

export async function ageSession(db: Client, sessionId: string) {
  const aged = await db.query(
    `UPDATE "Session" SET "createdAt" = NOW() - INTERVAL '16 minutes' WHERE id = $1`,
    [sessionId],
  );
  expect(aged.rowCount).toBe(1);
}
