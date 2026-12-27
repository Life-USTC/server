import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { handleMcpRequest } from "@/lib/api/routes/mcp-request-handler";
import { createMcpServer } from "./server";

const endpoint = new URL("http://mcp.test/api/mcp");

for (const mode of ["legacy", "auto"] as const) {
  test(`MCP ${mode} serves discovery and preserves call errors`, async () => {
    const client = new Client(
      { name: "local-mcp-tests", version: "1" },
      { versionNegotiation: { mode } },
    );
    const transport = new StreamableHTTPClientTransport(endpoint, {
      fetch: (input, init) => handleMcpRequest(new Request(input, init)),
    });
    try {
      const publicTool = "catalog_section_search";
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert(tools.some(({ name }) => name === publicTool));
      assert(tools.some(({ name }) => name === "graphql_operation_run"));
      const invalid = await client.callTool({
        name: publicTool,
        arguments: { search: "" },
      });
      assert.equal(invalid.isError, true);
      await assert.rejects(
        client.callTool({ name: "catalog_missing_example", arguments: {} }),
        /not found/,
      );
    } finally {
      await client.close();
    }
  });
}

test("MCP rejects JSON-RPC batches before checking tool scopes", async () => {
  const call = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "workspace_todo_create", arguments: {} },
  };
  for (const length of [0, 1, 2, 50, 51]) {
    const response = await handleMcpRequest(
      new Request(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Array(length).fill(call)),
      }),
    );
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("www-authenticate"), null);
    assert.deepEqual(await response.json(), {
      jsonrpc: "2.0",
      error: { code: -32600, message: "Invalid Request" },
      id: null,
    });
  }
});

test("GraphQL scope challenges reach the MCP client", async () => {
  const handler = createMcpHandler(
    () => createMcpServer("graphql_operation_run"),
    {
      legacy: "stateless",
    },
  );
  const client = new Client(
    { name: "local-mcp-tests", version: "1" },
    { versionNegotiation: { mode: "legacy" } },
  );
  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: (input, init) =>
      handler.fetch(new Request(input, init), {
        authInfo: {
          token: "local-test",
          clientId: "test-client",
          scopes: ["workspace.todo:read"],
          extra: { userId: "scope-test-user" },
        },
      }),
  });
  try {
    await client.connect(transport);
    for (const args of [
      { operationId: "account.profile.get.v1" },
      {
        document:
          "query Profile { account { ...Fields } } fragment Fields on Account { me: profile { email } }",
      },
    ]) {
      const result = await client.callTool({
        name: "graphql_operation_run",
        arguments: args,
      });
      assert.equal(result.isError, true);
      const challenge = result._meta?.["mcp/www_authenticate"];
      assert(Array.isArray(challenge) && challenge.length === 1);
      assert.match(String(challenge[0]), /error="insufficient_scope"/);
      assert.match(String(challenge[0]), /scope="account.profile:read"/);
    }
  } finally {
    await client.close();
  }
});
