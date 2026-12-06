import {
  ownAnonymousMcpHarness,
  ownMcpHarness,
} from "../integration/mcp/_harness/client";
import { nodeHttpTest } from "./node-http-contract-fixture";
import type { NodeProtocolRuntime } from "./node-protocol-runtime";

/** Track each real route response, including bodies an assertion does not read. */
export function ownProtocolRoute<Args extends unknown[], Result>(
  runtime: NodeProtocolRuntime,
  handler: (...args: Args) => Promise<Result>,
) {
  return (...args: Args) => runtime.request(() => handler(...args));
}

// The HTTP listener is lazy: only fixtures that request http start it.
export const mcpProtocolTest = nodeHttpTest.extend(
  "mcpSessions",
  async ({ protocolRuntime, onTestFinished }, { onCleanup }) => {
    const clients: { close(): Promise<void> }[] = [];
    let closed = false;
    function ownClient<T extends { close(): Promise<void> }>(client: T): T {
      if (closed) throw new Error("MCP protocol sessions are closed");
      clients.push(client);
      return client;
    }
    onCleanup(async () => {
      closed = true;
      // Abort pending SDK initialization/calls and await native handlers first.
      const results = await Promise.allSettled(
        clients.map((client) => client.close()),
      );
      // Await borrowed workflow cleanup; its cached failure belongs to the
      // enclosing protocolRuntime fixture, which reports it after all cleanup.
      await Promise.allSettled([protocolRuntime.drain()]);
      const failures = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      );
      if (failures.length) {
        const error = new AggregateError(
          failures,
          "MCP protocol cleanup failed",
        );
        onTestFinished(() => {
          throw error;
        });
      }
    });
    function own(userId: string | null, scopes?: readonly string[]) {
      if (closed) throw new Error("MCP protocol sessions are closed");
      const runtime = { run: protocolRuntime.request };
      const owned =
        userId === null
          ? ownAnonymousMcpHarness(runtime)
          : ownMcpHarness(userId, scopes, runtime);
      ownClient(owned.client);
      return owned;
    }
    async function createMcpHarness(
      userId: string,
      scopes?: readonly string[],
    ) {
      const owned = own(userId, scopes);
      await protocolRuntime.request(() => owned.initialize());
      return owned.client;
    }
    async function createAnonymousMcpHarness() {
      const owned = own(null);
      await protocolRuntime.request(() => owned.initialize());
      return owned.client;
    }
    return { own, createMcpHarness, createAnonymousMcpHarness, ownClient };
  },
);
