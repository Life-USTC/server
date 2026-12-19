import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { z } from "zod";

const sha = z.string().regex(/^[a-f0-9]{40}$/);
const deployment = z.object({
  source: z.literal("wrangler"),
  versions: z.tuple([
    z.object({ version_id: z.uuid(), percentage: z.literal(100) }),
  ]),
  annotations: z.object({
    "workers/triggered_by": z.literal("deployment"),
    "workers/message": z.string(),
  }),
});

// Compare the entire committed tree with the live deployment, even in a
// shallow checkout. A superseded or failed build never supplies the baseline.
export function workerInputs(commit: string) {
  const tree = execFileSync("git", ["ls-tree", "-r", sha.parse(commit)], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  const hash = createHash("sha256");
  for (const entry of tree.split("\n")) {
    // Git quotes unusual names. Keep them, symlinks and submodules by default.
    const [mode, path] = entry.split("\t");
    if (
      mode.startsWith("100644 blob ") &&
      (/^tests\/workflows\/[\w.-]+\.spec\.ts$/.test(path) ||
        /^docs\/(?:[\w./-]+\.md|(?:features|policies)\/[\w-]+\.yaml)$/.test(
          path,
        ) ||
        /^\.github\/[\w./-]+\.(?:ya?ml|md)$/.test(path))
    ) {
      continue;
    }
    hash.update(entry).update("\n");
  }
  return hash.digest("base64url");
}

export function matchesLiveWorker(
  status: unknown,
  commit: string,
  inputs: string,
) {
  const active = deployment.safeParse(status);
  if (!active.success) return false;
  const message = active.data.annotations["workers/message"];
  const match = /^server@([a-f0-9]{40}) inputs=([\w-]{43})$/.exec(message);
  // Retrying the deployed commit deliberately rebuilds it, including after
  // changes to build-time settings outside Git.
  return !!match && match[1] !== commit && match[2] === inputs;
}

async function main() {
  const check = process.argv[2] === "--check";
  if (process.argv.length !== (check ? 3 : 2)) {
    throw new Error("Usage: bun run release:worker [--check]");
  }
  const head = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (
    !check &&
    (process.env.WORKERS_CI !== "1" ||
      process.env.WORKERS_CI_BRANCH !== "main" ||
      process.env.WORKERS_CI_COMMIT_SHA !== head)
  ) {
    throw new Error(
      "Production releases require the Workers Builds main checkout",
    );
  }
  const inputs = workerInputs(head);
  let unchanged = false;
  try {
    const status = execFileSync(
      "node",
      [
        "node_modules/wrangler/bin/wrangler.js",
        "deployments",
        "status",
        "--json",
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 15_000,
      },
    );
    unchanged = matchesLiveWorker(JSON.parse(status), head, inputs);
  } catch {
    console.warn(
      "Could not verify the live deployment. A full release is required.",
    );
  }
  if (unchanged) {
    console.log(
      `Skipping ${head}. Production already serves these Worker inputs.`,
    );
    return;
  }
  console.log(`Full Worker release required for ${head}`);
  if (check) return;

  await Bun.$`bun run build`;
  // Wrangler still runs wait-for-worker-release.ts immediately before upload.
  const message = `server@${head} inputs=${inputs}`;
  await Bun.$`node node_modules/wrangler/bin/wrangler.js deploy --message ${message}`;
}

if (import.meta.main) await main();
