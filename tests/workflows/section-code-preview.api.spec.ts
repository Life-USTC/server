import { randomInt } from "node:crypto";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client as PgClient } from "pg";

test("preview shared section codes in the selected term, then add and remove the matches", async ({
  request,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "section-preview", version: "1.0.0" });
  const path = "/api/catalog/sections/match-codes";
  const code = "PE_126w.01";
  const first = randomInt(50000000, 100000000);
  const ids = [first, first + 1, first + 2, first + 3, first + 4];
  let inserted = false;
  await db.connect();
  try {
    const {
      rows: [current, previous],
    } = await db.query(
      `SELECT "semesterId", "courseId" FROM "Section" WHERE "jwId" IN (9902002,9902004) ORDER BY "jwId"`,
    );
    const semesterId = current.semesterId;
    // Two active matches, one in another term, one false wildcard match, one retired.
    await db.query(
      `INSERT INTO "Section" ("jwId","courseId","semesterId",code,"retiredAt")
       VALUES ($1,$6,$7,$9,NULL),($2,$6,$7,$9,NULL),($3,$6,$8,$9,NULL),
              ($4,$6,$7,'PEX126w.01',NULL),($5,$6,$7,$9,now())`,
      [...ids, current.courseId, semesterId, previous.semesterId, code],
    );

    inserted = true;
    const codes = [` ${code.toUpperCase()} `, code.toLowerCase()];
    const expected = {
      semester: { id: semesterId },
      total: 2,
      matchedCodes: [code, code],
      unmatchedCodes: [],
      suggestions: {},
      sections: ids.slice(0, 2).map((jwId) => ({ jwId, code })),
    };
    const preview = await request.post(path, { data: { codes, semesterId } });
    await expect(preview).toBeOK();
    expect(await preview.json()).toMatchObject(expected);
    const other = await request.post(path, {
      data: { codes, semesterId: previous.semesterId },
    });
    await expect(other).toBeOK();
    expect(await other.json()).toMatchObject({
      semester: { id: previous.semesterId },
      total: 1,
      sections: [{ jwId: ids[2], code }],
    });

    const typo = await request.post(path, {
      data: { codes: ["PE_126w.02"], semesterId },
    });
    await expect(typo).toBeOK();
    expect((await typo.json()).suggestions).toEqual({
      "PE_126w.02": [code, "PEX126w.01"],
    });

    const mixed = await request.post(path, {
      data: { codes: [...codes, "not-found.01"], semesterId },
    });
    await expect(mixed).toBeOK();
    expect(await mixed.json()).toMatchObject({
      ...expected,
      unmatchedCodes: ["not-found.01"],
    });

    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { origin: endpoint.origin } },
      }),
    );
    for (const mode of ["default", "full"]) {
      const result = await client.callTool({
        name: "catalog_section_match_preview",
        arguments: { codes, semesterId, mode },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        ...expected,
        success: true,
        note: expect.stringContaining("not official USTC course enrollment"),
      });
    }

    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    const query = await request.post("/api/workspace/subscriptions/query", {
      data: { codes, semesterId },
    });
    await expect(query).toBeOK();
    expect(await query.json()).toMatchObject({
      ...expected,
      matchedCodes: [code.toUpperCase()],
    });
    const membershipSql = `SELECT c."jwId" FROM "UserSectionSubscription" s
      JOIN "Section" c ON c.id=s."sectionId" WHERE c."jwId" = ANY($1::int[]) ORDER BY c."jwId"`;
    const oversized = await request.post(path, {
      data: { codes: Array(501).fill(code), semesterId },
    });
    expect(oversized.status()).toBe(400);
    expect((await db.query(membershipSql, [ids])).rows).toEqual([]);

    const batch = "/api/workspace/subscriptions/batch";
    const add = await request.post(batch, {
      data: { action: "add", codes, semesterId },
    });
    await expect(add).toBeOK();
    expect(await add.json()).toMatchObject({
      ...expected,
      matchedCodes: [code.toUpperCase()],
      action: "add",
      addedCount: 2,
      unchangedCount: 0,
      removedCount: 0,
    });
    expect((await db.query(membershipSql, [ids])).rows).toEqual([
      { jwId: first },
      { jwId: first + 1 },
    ]);

    const remove = await request.post(batch, {
      data: { action: "remove", codes, semesterId },
    });
    await expect(remove).toBeOK();
    // Removal can also drop a membership in a retired section with this code.
    expect(await remove.json()).toMatchObject({
      action: "remove",
      matchedCodes: [code.toUpperCase()],
      unmatchedCodes: [],
      total: 3,
      addedCount: 0,
      removedCount: 2,
      unchangedCount: 1,
    });
    expect((await db.query(membershipSql, [ids])).rows).toEqual([]);
  } finally {
    await client.close();
    if (inserted)
      await db.query(
        'DELETE FROM "Section" WHERE "jwId" = ANY($1::int[]) AND code = ANY($2::text[])',
        [ids, [code, "PEX126w.01"]],
      );
    await db.end();
  }
});
