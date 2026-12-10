import { z } from "zod";

const repository = "https://api.github.com/repos/Life-USTC/server/";
const branch = "main";
const maxWaitMs = 12 * 60_000;
const pollIntervalMs = 30_000;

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

async function readGitHub(path: string): Promise<unknown> {
  const headers = new Headers({
    Accept: "application/vnd.github+json",
    "User-Agent": "Life-USTC-Worker-Release",
  });
  const token = process.env.RELEASE_GITHUB_TOKEN;
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(new URL(path, repository), {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new Error(`GitHub returned HTTP ${response.status} for ${path}`);
  return response.json();
}

async function requireCurrentHead(sha: string) {
  const ref = refSchema.parse(await readGitHub(`git/ref/heads/${branch}`));
  if (ref.object.sha !== sha) {
    throw new Error(`Worker build ${sha} was superseded by ${ref.object.sha}`);
  }
}

async function requiresMigration(sha: string) {
  const pageSize = 100;
  for (let page = 1; ; page += 1) {
    const commit = commitSchema.parse(
      await readGitHub(`commits/${sha}?per_page=${pageSize}&page=${page}`),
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

async function latestRun(workflow: string, sha?: string) {
  const query = new URLSearchParams({ branch, event: "push", per_page: "1" });
  if (sha) query.set("head_sha", sha);
  const { workflow_runs } = runsSchema.parse(
    await readGitHub(`actions/workflows/${workflow}/runs?${query}`),
  );
  const run = workflow_runs[0];
  return !sha || run?.head_sha === sha ? run : undefined;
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
  const deadline = Date.now() + maxWaitMs;
  await requireCurrentHead(sha);
  const migrationRequired = await requiresMigration(sha);
  let ciPassed = false;
  while (Date.now() < deadline) {
    ciPassed ||= passed("CI", await latestRun("ci.yml", sha));
    if (ciPassed) {
      const migration = await latestRun(
        "db-migrate-deploy.yml",
        migrationRequired ? sha : undefined,
      );
      if (
        (!migration && !migrationRequired) ||
        passed("DB Migrate Deploy", migration)
      ) {
        await requireCurrentHead(sha);
        console.log(`Worker release checks passed for ${sha}`);
        return;
      }
    }

    console.log(`Waiting for Worker release checks for ${sha}`);
    await Bun.sleep(
      Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())),
    );
  }
  throw new Error(`Worker release checks timed out for ${sha}`);
}

await main();
