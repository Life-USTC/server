import assert from "node:assert/strict";
import { test } from "node:test";
import { clientAttribution, safeProtocolFamily } from "./client-attribution";
import { summarizeMcpJsonRpcBody } from "./observability-summary";

const init = (name: unknown) => ({
  method: "initialize",
  params: { clientInfo: { name, version: "sensitive-version" } },
});
const tool = (name: unknown) => ({
  method: "tools/list",
  params: { _meta: { "io.modelcontextprotocol/clientInfo": { name } } },
});
const headers = new Headers({ "user-agent": "Cursor/1.0 private" });
function point(body: unknown) {
  return clientAttribution(summarizeMcpJsonRpcBody(body).client, headers);
}
test("MCP attributes a request once and favors declarations over product hints", () => {
  assert.deepEqual(point(init(" Claude Desktop ")), ["claude", "declared"]);
  assert.deepEqual(point(tool("codex_cli_rs")), ["codex", "declared"]);
  assert.deepEqual(point([tool("Claude"), init("claude-desktop")]), [
    "claude",
    "declared",
  ]);
  assert.deepEqual(point([init("Claude"), tool("ChatGPT")]), [
    "mixed",
    "declared",
  ]);
  assert.deepEqual(
    point({
      ...init("Claude"),
      params: { ...init("Claude").params, ...tool("Cursor").params },
    }),
    ["mixed", "declared"],
  );
  assert.deepEqual(point(tool(null)), ["cursor", "agent"]);
});
test("MCP attribution never echoes uncontrolled client or version strings", () => {
  for (const name of [
    "constructor",
    "__proto__",
    "Claude-secret",
    "private@example.org",
    "x".repeat(10000),
  ]) {
    const summary = summarizeMcpJsonRpcBody(init(name));
    assert.deepEqual(clientAttribution(summary.client, headers), [
      "other",
      "declared",
    ]);
    assert.equal(summary.client, "other");
    assert.ok(!JSON.stringify(summary).includes("sensitive-version"));
  }
  for (const agent of [
    "",
    "Mozilla/5.0 (Cursor)",
    "ClaudeX/2",
    "node",
    "python-httpx/1",
  ]) {
    assert.deepEqual(
      clientAttribution(undefined, new Headers({ "user-agent": agent })),
      ["unknown", "missing"],
    );
  }
  assert.equal(safeProtocolFamily("sensitive-version"), "other");
  assert.equal(safeProtocolFamily(undefined), "unspecified");
  assert.equal(safeProtocolFamily("2025-11-25"), "legacy");
  assert.equal(safeProtocolFamily("2026-07-28"), "modern");
});
