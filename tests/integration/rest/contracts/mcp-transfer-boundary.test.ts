import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect } from "@playwright/test";
import { z } from "zod";
import { test } from "../_shared/state-fixture";

test("upload.mcp-transfer-boundary", { tag: "@MCP/MCP" }, async ({
  isolatedWorker,
  rest: { db, origin },
  request,
  signAccessToken,
  run,
}) => {
  await run(async () => {
    const actor = await isolatedWorker.createActor();
    const userId = actor.id;
    const clientId = crypto.randomUUID();
    const scopes = ["workspace.upload:write", "workspace.upload:read"];
    await db.oAuthClient.create({
      data: {
        clientId,
        name: "MCP upload boundary",
        scopes,
        redirectUris: ["https://client.example/callback"],
      },
    });
    const consent = await db.oAuthConsent.create({
      data: { clientId, userId, scopes },
    });
    const sign = (resource: string) =>
      signAccessToken({
        clientId,
        userId,
        grantId: consent.grantId,
        scopes,
        resource: resource,
        issuedAt: Math.floor(Date.now() / 1000),
        expiresAt: Math.floor(Date.now() / 1000) + 300,
      });
    const mcpToken = await sign(`${origin}/api/mcp`);
    const restToken = await sign(`${origin}/api/auth`);
    const client = new Client(
      { name: "upload-boundary", version: "1" },
      { versionNegotiation: { mode: { pin: "2026-07-28" } } },
    );
    const content = "private object bytes unique to this contract";
    try {
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${origin}/api/mcp`), {
          requestInit: { headers: { authorization: `Bearer ${mcpToken}` } },
        }),
      );
      async function operation(
        operationId: string,
        variables: Record<string, unknown>,
      ) {
        const result = await client.callTool({
          name: "graphql_operation_run",
          arguments: {
            operationId,
            variables,
            confirmed: true,
            locale: "en-us",
          },
        });
        expect(JSON.stringify(result)).not.toContain(content);
        expect(result.content.every((item) => item.type === "text")).toBe(true);
        return result;
      }
      async function emptyBucket() {
        const response = await request.get("/__test/storage/uploads?list", {
          headers: { "x-test-storage-secret": "local-test-storage-observer" },
        });
        expect(response.status()).toBe(200);
        expect((await response.json()).objects).toEqual([]);
      }
      const pendingBefore = await db.uploadPending.count({ where: { userId } });
      for (const field of ["bytes", "file", "body"]) {
        const denied = await operation("workspace.upload.session.create.v1", {
          input: {
            filename: "boundary.txt",
            size: content.length,
            [field]: "unaccepted-binary-input",
          },
        });
        expect(denied.isError).toBe(true);
      }
      expect(await db.uploadPending.count({ where: { userId } })).toBe(
        pendingBefore,
      );
      await emptyBucket();
      const created = await operation("workspace.upload.session.create.v1", {
        input: {
          filename: "boundary.txt",
          contentType: "text/plain",
          size: content.length,
        },
      });
      expect(created.isError).not.toBe(true);
      expect(created).toMatchObject({ structuredContent: { success: true } });
      const session = z
        .object({
          data: z.object({
            uploadSessionCreate: z.looseObject({
              key: z.string(),
              url: z.string(),
            }),
          }),
        })
        .parse(created.structuredContent).data.uploadSessionCreate;
      const key = session.key;
      expect(Object.keys(session).sort()).toEqual([
        "key",
        "maxFileSizeBytes",
        "quotaBytes",
        "url",
        "usedBytes",
      ]);
      expect(new URL(session.url).origin).toBe(origin);
      expect(new URL(session.url).pathname).toBe(
        "/api/workspace/uploads/object",
      );
      expect(new URL(session.url).searchParams.get("key")).toBe(key);
      expect(
        (await db.uploadPending.findUniqueOrThrow({ where: { key } })).phase,
      ).toBe("reserved");
      const reservedBefore = await db.uploadPending.findUniqueOrThrow({
        where: { key },
      });
      const rejectedPut = await request.fetch(session.url, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${mcpToken}`,
          "content-type": "text/plain",
        },
        data: content,
      });
      expect(rejectedPut.status()).toBe(401);
      await rejectedPut.text();
      expect(
        await db.uploadPending.findUniqueOrThrow({ where: { key } }),
      ).toEqual(reservedBefore);
      await emptyBucket();
      expect(
        (await db.uploadPending.findUniqueOrThrow({ where: { key } })).phase,
      ).toBe("reserved");
      const put = await request.fetch(session.url, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${restToken}`,
          "content-type": "text/plain",
        },
        data: content,
      });
      expect(put.status()).toBe(200);
      await put.text();
      expect(
        (await db.uploadPending.findUniqueOrThrow({ where: { key } })).phase,
      ).toBe("uploaded");
      const completionInput = {
        key,
        filename: "boundary.txt",
        contentType: "text/plain",
      };
      for (const field of ["bytes", "file", "body"])
        expect(
          (
            await operation("workspace.upload.complete.v1", {
              input: { ...completionInput, [field]: "unaccepted-binary-input" },
            })
          ).isError,
        ).toBe(true);
      expect(await db.upload.count({ where: { key } })).toBe(0);
      const completed = await operation("workspace.upload.complete.v1", {
        input: completionInput,
      });
      expect(completed).toMatchObject({ structuredContent: { success: true } });
      const upload = z
        .object({
          data: z.object({
            uploadSessionComplete: z.object({
              upload: z.looseObject({ id: z.string(), size: z.number() }),
            }),
          }),
        })
        .parse(completed.structuredContent).data.uploadSessionComplete.upload;
      expect(upload.size).toBe(content.length);
      expect(Object.keys(upload).sort()).toEqual([
        "createdAt",
        "filename",
        "id",
        "key",
        "size",
      ]);
      const renamed = await operation("workspace.upload.rename.v1", {
        id: upload.id,
        filename: "renamed.txt",
      });
      expect(renamed).toMatchObject({
        structuredContent: {
          data: { uploadRename: { upload: { filename: "renamed.txt" } } },
        },
      });
      const downloadUrl = `${origin}/api/workspace/uploads/${upload.id}/download`;
      const deniedDownload = await request.fetch(downloadUrl, {
        headers: { authorization: `Bearer ${mcpToken}` },
      });
      expect(deniedDownload.status()).toBe(401);
      await deniedDownload.text();
      const download = await request.fetch(downloadUrl, {
        headers: { authorization: `Bearer ${restToken}` },
      });
      expect(download.status()).toBe(200);
      expect(await download.text()).toBe(content);
      const deleted = await operation("workspace.upload.delete.v1", {
        id: upload.id,
      });
      expect(deleted).toMatchObject({
        structuredContent: {
          data: {
            uploadDelete: {
              id: upload.id,
              success: true,
              deletedSize: content.length,
            },
          },
        },
      });
      await emptyBucket();
      expect(await db.upload.count({ where: { key } })).toBe(0);
    } finally {
      await client.close();
    }
  });
});
