const OWNER_DATABASE_ENV = "FUNCTION_OWNER_DATABASE_URL";

const runtimeConnections = [
  {
    env: "DATABASE_URL",
    hyperdrive: "CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE",
  },
  {
    env: "AUTH_DATABASE_URL",
    hyperdrive: "CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_AUTH",
  },
  {
    env: "MAINTENANCE_DATABASE_URL",
    hyperdrive:
      "CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_MAINTENANCE",
  },
] as const;

export type WorkerDatabaseEnvironment = Record<
  | typeof OWNER_DATABASE_ENV
  | (typeof runtimeConnections)[number]["env" | "hyperdrive"],
  string
>;

function requireEnvironmentValue(
  input: NodeJS.ProcessEnv,
  name: string,
): string {
  const value = input[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} is required for real Worker tests; prepare the disposable database and connections described in docs/local-development.md`,
    );
  }
  return value;
}

/**
 * Resolve the only database topology accepted by REST and browser Worker
 * tests. The owner URL is deliberately retained for the test process and
 * omitted from the environment passed to the Worker launcher.
 */
export function resolveWorkerDatabaseEnvironment(
  input: NodeJS.ProcessEnv = process.env,
): WorkerDatabaseEnvironment {
  const environment = {} as WorkerDatabaseEnvironment;
  for (const name of [
    OWNER_DATABASE_ENV,
    ...runtimeConnections.map(({ env }) => env),
    ...runtimeConnections.map(({ hyperdrive }) => hyperdrive),
  ] as const) {
    environment[name] = requireEnvironmentValue(input, name);
  }

  const owner = environment[OWNER_DATABASE_ENV];
  const ownerMatches = runtimeConnections
    .flatMap(({ env, hyperdrive }) => [env, hyperdrive])
    .filter((name) => environment[name] === owner);
  if (ownerMatches.length > 0) {
    throw new Error(
      `${ownerMatches.join(", ")} must not use ${OWNER_DATABASE_ENV}; the Worker may only receive restricted runtime URLs`,
    );
  }

  const mismatchedHyperdrives = runtimeConnections.filter(
    ({ env, hyperdrive }) => environment[env] !== environment[hyperdrive],
  );
  if (mismatchedHyperdrives.length > 0) {
    throw new Error(
      `Worker Hyperdrive URL mapping is invalid: ${mismatchedHyperdrives
        .map(({ env, hyperdrive }) => `${hyperdrive} must equal ${env}`)
        .join(", ")}`,
    );
  }

  const distinctRuntimeUrls = new Set(
    runtimeConnections.map(({ env }) => environment[env]),
  );
  if (distinctRuntimeUrls.size !== runtimeConnections.length) {
    throw new Error(
      "DATABASE_URL, AUTH_DATABASE_URL, and MAINTENANCE_DATABASE_URL must be three distinct restricted runtime URLs",
    );
  }

  return environment;
}

/**
 * Build Wrangler's process environment while keeping the elevated fixture
 * connection in the Playwright process only.
 */
export function getWorkerProcessEnvironment(
  input: NodeJS.ProcessEnv = process.env,
) {
  const { [OWNER_DATABASE_ENV]: _owner, ...environment } = {
    ...input,
    ...resolveWorkerDatabaseEnvironment(input),
  };
  return environment;
}
