import { z } from "zod";

const repository = "https://api.github.com/repos/Life-USTC/server/";
const branch = "main";
const maxWaitMs = 12 * 60_000;
const pollIntervalMs = 30_000;
const ciPollIntervalMs = 60_000;
const maxRetries = 2;

type Release = { sha: string; deadline: number };

const shaSchema = z.string().regex(/^[0-9a-f]{40}$/);
const refSchema = z.object({ object: z.object({ sha: shaSchema }) });
const commitSchema = z.object({
  files: z.array(
    z.object({
      filename: z.string(),
      previous_filename: z.string().optional(),
    }),
  ),
});
const runsSchema = z.object({
  workflow_runs: z.array(
    z.object({
      head_sha: shaSchema,
      status: z.string(),
      conclusion: z.string().nullable(),
      html_url: z.url(),
    }),
  ),
});
type WorkflowRun = z.infer<typeof runsSchema>["workflow_runs"][number];

// Match db-migrate-deploy.yml's push filter, including renamed Prisma files.
const seedFiles = new Set([
  "prisma/seed.sql",
  "prisma/seed.sh",
  "prisma/seed-credentials.ts",
]);

function remainingMs({ deadline, sha }: Release) {
  const remaining = deadline - Date.now();
  if (remaining <= 0)
    throw new Error(`Worker release checks timed out for ${sha}`);
  return remaining;
}

function retryDelayMs(response: Response | undefined, retry: number) {
  const backoff = 1_000 * 2 ** retry;
  if (!response) return backoff;
  const { headers, status } = response;
  // A 403 alone does not identify the cause. Use GitHub's conservative
  // fallback for a possible secondary limit when no wait is specified.
  const possibleLimit = status === 403 || status === 429;
  if (!possibleLimit && ![408, 500, 502, 503, 504].includes(status))
    return null;

  const after = headers.get("retry-after");
  const reset = headers.get("x-ratelimit-reset");
  let delay = 0;
  if (after) {
    delay = /^\d+$/.test(after)
      ? Number(after) * 1_000
      : Date.parse(after) - Date.now() || 0;
  }
  if (
    headers.get("x-ratelimit-remaining") === "0" &&
    reset &&
    /^\d+$/.test(reset)
  ) {
    delay = Math.max(delay, Number(reset) * 1_000 - Date.now());
  }
  if (possibleLimit && delay <= 0) return 60_000 * 2 ** retry;
  return Math.max(backoff, delay);
}

async function readGitHub(release: Release, path: string): Promise<unknown> {
  const headers = new Headers({
    Accept: "application/vnd.github+json",
    "User-Agent": "Life-USTC-Worker-Release",
  });
  const token = process.env.RELEASE_GITHUB_TOKEN;
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const url = new URL(path, repository);
  for (let retry = 0; ; retry++) {
    const signal = AbortSignal.timeout(Math.min(10_000, remainingMs(release)));
    let response: Response | undefined;
    try {
      response = await fetch(url, { headers, redirect: "error", signal });
      if (response.ok) return await response.json();
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new Error(`Invalid GitHub JSON for ${path}`);
      // Fetch can also fail while reading the body. Never log its contents,
      // request headers or the underlying transport error.
      response = undefined;
    }
    await response?.body?.cancel();
    const reason = response ? `HTTP ${response.status}` : "request failure";
    const delay = retryDelayMs(response, retry);
    if (delay === null || retry >= maxRetries)
      throw new Error(`GitHub ${reason} for ${path}`);
    if (delay >= remainingMs(release)) {
      const wait = Number.isSafeInteger(delay) ? ` (${delay} ms)` : "";
      throw new Error(
        `GitHub ${reason} for ${path}. Retry delay${wait} would reach the release deadline`,
      );
    }
    console.warn(`GitHub ${reason} for ${path}. Retrying in ${delay} ms`);
    await Bun.sleep(delay);
  }
}

async function requireCurrentHead(release: Release) {
  const { sha } = release;
  const ref = refSchema.parse(
    await readGitHub(release, `git/ref/heads/${branch}`),
  );
  if (ref.object.sha !== sha) {
    throw new Error(`Worker build ${sha} was superseded by ${ref.object.sha}`);
  }
}

async function requiresMigration(release: Release) {
  const pageSize = 100;
  for (let page = 1; ; page += 1) {
    const commit = commitSchema.parse(
      await readGitHub(
        release,
        `commits/${release.sha}?per_page=${pageSize}&page=${page}`,
      ),
    );
    if (
      commit.files.some(({ filename, previous_filename }) =>
        [filename, previous_filename].some(
          (path) => path?.startsWith("prisma/") && !seedFiles.has(path),
        ),
      )
    ) {
      return true;
    }
    if (commit.files.length < pageSize) return false;
  }
}

async function latestRun(release: Release, workflow: string, exact = true) {
  const query = new URLSearchParams({ branch, event: "push", per_page: "1" });
  if (exact) query.set("head_sha", release.sha);
  const { workflow_runs } = runsSchema.parse(
    await readGitHub(release, `actions/workflows/${workflow}/runs?${query}`),
  );
  const run = workflow_runs[0];
  return !exact || run?.head_sha === release.sha ? run : undefined;
}

function passed(workflow: string, run?: WorkflowRun) {
  if (run?.status !== "completed") return false;
  if (run.conclusion !== "success") {
    throw new Error(
      `${workflow} finished with ${run.conclusion} on ${run.head_sha} (${run.html_url})`,
    );
  }
  return true;
}

async function main() {
  const command = process.env.WRANGLER_COMMAND;
  if (
    process.env.WORKERS_CI !== "1" ||
    (command !== "deploy" && command !== "versions upload")
  ) {
    return;
  }

  const buildBranch = process.env.WORKERS_CI_BRANCH;
  if (!buildBranch) throw new Error("Workers Builds did not supply the branch");
  if (buildBranch !== branch) return;

  const sha = shaSchema.parse(process.env.WORKERS_CI_COMMIT_SHA);
  const release = { sha, deadline: Date.now() + maxWaitMs };
  await requireCurrentHead(release);
  const migrationRequired = await requiresMigration(release);
  let ciPassed = false;
  for (;;) {
    const ci = ciPassed ? undefined : await latestRun(release, "ci.yml");
    ciPassed ||= passed("CI", ci);
    if (ciPassed) {
      const migration = await latestRun(
        release,
        "db-migrate-deploy.yml",
        migrationRequired,
      );
      if (
        (!migration && !migrationRequired) ||
        passed("DB Migrate Deploy", migration)
      ) {
        await requireCurrentHead(release);
        // A slow final ref read must not approve an expired build.
        remainingMs(release);
        console.log(`Worker release checks passed for ${sha}`);
        return;
      }
    }

    console.log(`Waiting for Worker release checks for ${sha}`);
    // Space out known pending CI reads, but leave at least one short
    // interval for the final CI, migration and branch checks.
    const remaining = remainingMs(release);
    const interval =
      ci && !ciPassed && remaining >= ciPollIntervalMs + pollIntervalMs
        ? ciPollIntervalMs
        : pollIntervalMs;
    await Bun.sleep(Math.min(interval, remaining));
  }
}

await main();
