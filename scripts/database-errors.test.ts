import { expect, test } from "bun:test";
import { serializeError } from "../src/lib/log/app-logger-core";

test("production database diagnostics preserve codes without SQL or parameters", () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const secret = "private SQL and parameters";
    const wrapped = serializeError({
      code: "P2034",
      message: secret,
      meta: { sqlState: "40P01", query: secret },
    });
    expect(wrapped).toEqual({
      name: "Object",
      code: "40P01",
      prismaCode: "P2034",
      databaseFailure: "deadlock",
    });
    for (const [code, databaseFailure] of [
      ["40001", "serialization_failure"],
      ["55P03", "lock_unavailable"],
      ["57014", "query_canceled"],
      ["42501", "permission_denied"],
      ["53100", "disk_full"],
      ["53200", "out_of_memory"],
      ["53300", "too_many_connections"],
      ["08006", "connection"],
      ["23505", "constraint"],
      ["P2024", "pool_timeout"],
      ["P2034", "write_conflict_or_deadlock"],
      ["P1001", "connection"],
      ["P2003", "constraint"],
    ]) {
      expect(serializeError({ code })).toMatchObject({ databaseFailure });
    }
    expect(
      serializeError({
        code: "P2028",
        meta: { error: "Unable to start a transaction in the given time." },
      }),
    ).toMatchObject({ databaseFailure: "transaction_start_timeout" });
    expect(
      serializeError({
        code: "P2028",
        meta: { operation: "query", timeout: 100, timeTaken: 103 },
      }),
    ).toMatchObject({
      databaseFailure: "transaction_execution_timeout",
      transaction: {
        reason: "execution_timeout",
        operation: "query",
        timeoutMs: 100,
        elapsedMs: 103,
      },
    });
    for (const code of [undefined, "P2028", "P2010", "XXXXX"]) {
      expect(
        serializeError({ code, message: "40P01 deadlock" }),
      ).not.toHaveProperty("databaseFailure");
    }
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
