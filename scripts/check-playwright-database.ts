const overridePrefix = "CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_";
const legacyPrefix = "WRANGLER_HYPERDRIVE_LOCAL_CONNECTION_STRING_";
const { hyperdrive = [] } = Bun.JSONC.parse(
  await Bun.file("wrangler.dev.jsonc").text(),
) as { hyperdrive?: { binding: string; localConnectionString?: string }[] };

const implicitDevelopmentBindings = hyperdrive.filter(
  ({ binding, localConnectionString }) => {
    if (!localConnectionString) return false;
    if (
      Bun.env[`${overridePrefix}${binding}`] ||
      Bun.env[`${legacyPrefix}${binding}`]
    ) {
      return false;
    }

    const url = URL.parse(localConnectionString);
    return (
      url &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      (url.port || "5432") === "5432" &&
      url.pathname === "/life_ustc_dev"
    );
  },
);

if (implicitDevelopmentBindings.length > 0) {
  const overrides = implicitDevelopmentBindings
    .map(({ binding }) => `${overridePrefix}${binding}`)
    .join(", ");
  throw new Error(
    `Missing isolated workflow database. Set ${overrides} before running Playwright. See docs/test-runtime.md.`,
  );
}
