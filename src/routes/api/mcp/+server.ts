import {
  mcpDeleteRoute,
  mcpGetRoute,
  mcpOptionsRoute,
  mcpPostRoute,
} from "@/lib/api/routes/mcp";
import type { RequestHandler } from "./$types";

export const trailingSlash = "ignore";

/**
 * Standalone GET streams are disabled for the stateless MCP transport.
 */
export const GET: RequestHandler = ({ request }) => mcpGetRoute(request);

/**
 * Send an MCP Streamable HTTP JSON-RPC message.
 */
export const POST: RequestHandler = ({ request }) => mcpPostRoute(request);

/**
 * Close an MCP Streamable HTTP transport session.
 */
export const DELETE: RequestHandler = ({ request }) => mcpDeleteRoute(request);

/**
 * Return MCP transport CORS preflight headers.
 */
export const OPTIONS: RequestHandler = ({ request }) =>
  mcpOptionsRoute(request);
