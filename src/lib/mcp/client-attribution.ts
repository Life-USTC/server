// Product aliases only. Never pass request-controlled text through to metrics.
const products = {
  chatgpt: "chatgpt",
  "chatgpt-user": "chatgpt",
  "chatgpt-mcp": "chatgpt",
  claude: "claude",
  "claude-ai": "claude",
  "claude-desktop": "claude",
  "claude desktop": "claude",
  "claude-user": "claude",
  "claude-code": "claude_code",
  "claude code": "claude_code",
  "claude-cli": "claude_code",
  codex: "codex",
  "codex-cli": "codex",
  codex_cli_rs: "codex",
  cursor: "cursor",
  "cursor-vscode": "cursor",
  vscode: "vscode",
  "visual studio code": "vscode",
  "gemini-cli": "gemini_cli",
  "gemini cli": "gemini_cli",
  "mcp-inspector": "inspector",
  "model context protocol inspector": "inspector",
} as const;

export type McpClient =
  | (typeof products)[keyof typeof products]
  | "other"
  | "mixed";

export function declaredClient(value: unknown): McpClient | undefined {
  if (typeof value !== "string" || !value.trim()) return;
  const name = value.trim().toLowerCase();
  return Object.hasOwn(products, name)
    ? products[name as keyof typeof products]
    : "other";
}

export function combineClients(
  first?: McpClient,
  next?: McpClient,
): McpClient | undefined {
  if (first && next && first !== next) return "mixed";
  return first ?? next;
}

export function clientAttribution(
  declared: McpClient | undefined,
  headers: Headers,
) {
  if (declared) return [declared, "declared"] as const;
  // Only the leading product token is a hint. A browser comment, SDK or proxy
  // name provides no evidence of which application initiated the call.
  const token = headers
    .get("user-agent")
    ?.match(/^([a-z0-9_-]+)(?:[ /]|$)/i)?.[1];
  const hint = declaredClient(token);
  return hint && hint !== "other"
    ? ([hint, "agent"] as const)
    : (["unknown", "missing"] as const);
}

export function safeProtocolFamily(version: string | undefined) {
  if (version === undefined) return "unspecified";
  if (version === "2026-07-28") return "modern";
  if (
    [
      "2024-10-07",
      "2024-11-05",
      "2025-03-26",
      "2025-06-18",
      "2025-11-25",
    ].includes(version)
  )
    return "legacy";
  return "other";
}
