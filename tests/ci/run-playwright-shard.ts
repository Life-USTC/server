import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { JSONReport } from "@playwright/test/reporter";
import { playwrightInventory } from "./test-matrix";

const name = process.argv[2];
const { engine, selectors } = JSON.parse(
  readFileSync(join(".svelte-kit", "test-shards", `${name}.json`), "utf8"),
) as { engine: "browser" | "http"; selectors: string[] };
if (!selectors.length || new Set(selectors).size !== selectors.length)
  throw new Error(`${name}: empty or duplicated native selection`);
const directory = process.env.RUNNER_TEMP ?? process.env.TMPDIR ?? ".";
const list = join(directory, `${name}-tests.txt`);
const output = join(directory, `${name}-selection.json`);
writeFileSync(list, `${selectors.join("\n")}\n`);
const args = [
  "playwright",
  "test",
  ...(engine === "http"
    ? ["--config=playwright.api.config.ts"]
    : ["--project=chromium", "--project=mobile-chrome"]),
  "--fully-parallel",
  "--workers=32",
  `--test-list=${list}`,
];
// Native test lists permit an empty match. Verify the exact selection before
// execution so an invalid selector cannot silently drop or duplicate a case.
execFileSync("bunx", [...args, "--list", "--reporter=json"], {
  env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: output },
  stdio: "inherit",
});
const actual = playwrightInventory(
  JSON.parse(readFileSync(output, "utf8")) as JSONReport,
  engine,
).map((test) => test.selector);
if (JSON.stringify(actual.toSorted()) !== JSON.stringify(selectors.toSorted()))
  throw new Error(
    `${name}: native selection differs from the complete inventory`,
  );
console.log(`${name}: verified ${actual.length} selected cases`);
if (!process.argv.includes("--list"))
  execFileSync("bunx", args, { stdio: "inherit" });
