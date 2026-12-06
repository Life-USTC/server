import type { ownAnonymousMcpHarness } from "../integration/mcp/_harness/client";
import { mcpProtocolTest } from "./mcp-protocol-fixture";

/** Private catalog state, SDK transport, and workflow/request lifetimes. */
export const publicCatalogProtocolTest = mcpProtocolTest.extend<{
  _publicCatalogRevision: undefined;
  publicCatalogMcp: ReturnType<typeof ownAnonymousMcpHarness>;
}>({
  _publicCatalogRevision: async (
    { isolatedDatabase, protocolRuntime },
    use,
  ) => {
    // Private IDs repeat; the production L1 cache also needs a private revision.
    await protocolRuntime.run(() =>
      isolatedDatabase.owner.staticImportState.create({
        data: {
          id: "global",
          snapshotSha256: crypto.randomUUID().replaceAll("-", "").repeat(2),
          snapshotGeneratedAt: new Date(),
          transformRevision: 6,
        },
      }),
    );
    await use(undefined);
  },
  publicCatalogMcp: async ({ mcpSessions, _publicCatalogRevision }, use) => {
    await use(mcpSessions.own(null));
  },
});
