import { AsyncLocalStorage } from "node:async_hooks";
import type { McpDeliveryStatus } from "@/lib/mcp/observability-types";

export function observeMcpResponse(
  response: Response,
  record: (deliveryStatus: McpDeliveryStatus, responseBytes: number) => void,
): Response {
  // Workers can consume the response after leaving the application context.
  const recordInRequestContext = AsyncLocalStorage.bind(record);
  let responseBytes = 0;
  let finished = false;
  const finish = (status: McpDeliveryStatus) => {
    if (finished) return;
    finished = true;
    try {
      recordInRequestContext(status, responseBytes);
    } catch {
      // Telemetry must preserve the original response and stream errors.
    }
  };

  if (!response.body) {
    finish("complete");
    return response;
  }
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const chunk = await reader.read();
          if (finished) return;
          if (chunk.done) {
            finish("complete");
            reader.releaseLock();
            controller.close();
            return;
          }
          controller.enqueue(chunk.value);
          responseBytes += chunk.value.byteLength;
        } catch (error) {
          if (finished) return;
          finish("failed");
          reader.releaseLock();
          controller.error(error);
        }
      },
      async cancel(reason) {
        finish("cancelled");
        try {
          await reader.cancel(reason);
        } finally {
          reader.releaseLock();
        }
      },
    },
    { highWaterMark: 0 },
  );
  return new Response(body, response);
}
