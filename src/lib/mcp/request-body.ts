import {
  RouteBodyTooLargeError,
  readJsonBodyWithinLimit,
} from "@/lib/api/route-body-limit";
export const MCP_REQUEST_BODY_LIMIT_BYTES = 64 * 1024;

function jsonRpcErrorResponse(status: number, code: number, message: string) {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code, message },
      id: null,
    }),
    {
      status,
      headers: { "content-type": "application/json; charset=utf-8" },
    },
  );
}

export async function readMcpJsonBodyWithinLimit(
  request: Request,
): Promise<{ body: unknown } | { response: Response }> {
  if (
    request.method !== "POST" ||
    !request.headers.get("content-type")?.includes("application/json")
  ) {
    return { body: undefined };
  }

  try {
    const body = await readJsonBodyWithinLimit(
      request,
      MCP_REQUEST_BODY_LIMIT_BYTES,
    );
    if (Array.isArray(body)) {
      return {
        response: jsonRpcErrorResponse(400, -32600, "Invalid Request"),
      };
    }
    return { body };
  } catch (error) {
    if (error instanceof RouteBodyTooLargeError) {
      return { response: jsonRpcErrorResponse(413, -32000, error.message) };
    }
    if (!(error instanceof SyntaxError)) throw error;
    return {
      response: jsonRpcErrorResponse(400, -32700, "Parse error: Invalid JSON"),
    };
  }
}
