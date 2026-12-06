import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { Client } from "pg";
import { emit } from "./ci-profile.mjs";

const directory = process.env.CI_PROFILE_DIR;
if (!directory) throw new Error("CI_PROFILE_DIR is required");
mkdirSync(directory, { recursive: true });
const hz = Number(
  execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }).trim(),
);
const processes = new Map();
const born = Number(readFileSync("/proc/uptime", "utf8").split(" ")[0]);
function procSample() {
  const groups = {};
  for (const pid of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      const text = readFileSync(`/proc/${pid}/stat`, "utf8");
      const f = text
        .slice(text.lastIndexOf(")") + 2)
        .trim()
        .split(/\s+/);
      const key = `${pid}:${f[19]}`;
      let item = processes.get(key);
      if (!item) {
        const cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8");
        const kind =
          Number(pid) === process.pid
            ? "profiler"
            : /chrome|chromium|headless_shell/.test(cmd)
              ? "browser"
              : /\/workerd\b/.test(cmd)
                ? "workerd"
                : /\/esbuild\b/.test(cmd)
                  ? "esbuild"
                  : /isolated-worker-process/.test(cmd)
                    ? "wrangler-node"
                    : /node|bun/.test(cmd)
                      ? "test-node"
                      : "other";
        item = {
          pid: Number(pid),
          start_ticks: Number(f[19]),
          kind,
          initial:
            Number(f[19]) / hz < born ? Number(f[11]) + Number(f[12]) : 0,
          max: 0,
          rss_peak: 0,
        };
        processes.set(key, item);
      }
      item.max = Math.max(item.max, Number(f[11]) + Number(f[12]));
      item.rss_peak = Math.max(item.rss_peak, Number(f[21]) * 4096);
      groups[item.kind] ??= { pids: 0, threads: 0, rss: 0 };
      const group = groups[item.kind];
      group.pids++;
      group.threads += Number(f[17]);
      group.rss += Number(f[21]) * 4096;
    } catch (e) {
      if (!["ENOENT", "ESRCH"].includes(e.code)) throw e;
    }
  }
  return groups;
}
function cgroup() {
  const read = (name) => {
    try {
      return readFileSync("/sys/fs/cgroup/" + name, "utf8").trim();
    } catch {
      return null;
    }
  };
  return {
    cpu: read("cpu.stat"),
    memory: read("memory.current"),
    memory_peak: read("memory.peak"),
    io: read("io.stat"),
    pressure_cpu: read("cpu.pressure"),
    pressure_io: read("io.pressure"),
  };
}
const socket = (
  process.env.DOCKER_HOST ?? "unix:///var/run/docker.sock"
).replace(/^unix:\/\//, "");
const container = process.env.CI_PROFILE_DB_CONTAINER;
if (!container || !/^[a-f0-9]+$/.test(container))
  throw new Error("Postgres service container ID missing");
function dockerStats() {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        socketPath: socket,
        path: `/containers/${container}/stats?stream=false&one-shot=true`,
        timeout: 5000,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (s) => (body += s));
        res.on("end", () => {
          if (res.statusCode !== 200)
            return reject(new Error(`Docker stats ${res.statusCode}`));
          try {
            const d = JSON.parse(body);
            resolve({
              cpu: d.cpu_stats.cpu_usage.total_usage,
              memory: d.memory_stats.usage,
              io: d.blkio_stats,
              pids: d.pids_stats.current,
            });
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Docker stats timed out")));
    req.on("error", reject);
  });
}
const url = new URL(process.env.FUNCTION_OWNER_DATABASE_URL);
url.pathname = "/postgres";
const db = new Client({
  connectionString: url.href,
  application_name: "ci-profiler",
});
await db.connect();
await db.query("CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
await db.query("SET pg_stat_statements.track = 'none'");
await db.query("SELECT pg_stat_statements_reset()");
const configuration = {
  revision: process.env.GITHUB_SHA,
  node: process.version,
  bun: execFileSync("bun", ["--version"], { encoding: "utf8" }).trim(),
  postgres: (await db.query("SELECT version() AS version")).rows[0].version,
  runner: process.env.RUNNER_NAME,
  variant: process.env.CI_BENCH_VARIANT,
  port_base: process.env.E2E_WORKER_PORT_BASE || null,
  metadata_cache: process.env.MINIFLARE_CACHE_DIR || null,
  cpu_max: readFileSync("/sys/fs/cgroup/cpu.max", "utf8").trim(),
  memory_max: readFileSync("/sys/fs/cgroup/memory.max", "utf8").trim(),
  ephemeral_range: readFileSync(
    "/proc/sys/net/ipv4/ip_local_port_range",
    "utf8",
  ).trim(),
};
const start = {
  time_ms: Date.now(),
  cgroup: cgroup(),
  postgres: await dockerStats(),
};
emit("system.start", start);
let pending;
let error;
let ticks = 0;
async function tick() {
  const groups = procSample();
  const waits = await db.query(
    `SELECT state, wait_event_type, wait_event, count(*)::int AS backends, max(EXTRACT(EPOCH FROM clock_timestamp()-query_start)*1000)::float AS oldest_query_ms FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event`,
  );
  emit("system.sample", {
    groups,
    waits: waits.rows,
    cgroup: cgroup(),
    ...(ticks++ % 4 === 0 ? { postgres: await dockerStats() } : {}),
  });
}
const timer = setInterval(() => {
  if (!pending)
    pending = tick()
      .catch((e) => {
        error ??= e;
      })
      .finally(() => (pending = undefined));
}, 250);
const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
if (!args.length) throw new Error("A test command is required");
const child = spawn(args[0], args.slice(1), {
  stdio: "inherit",
  env: process.env,
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => child.kill(signal));
const result = await new Promise((resolve, reject) => {
  child.on("error", reject);
  child.on("close", (code, signal) => resolve({ code, signal }));
});
clearInterval(timer);
await pending;
try {
  procSample();
  const statements = await db.query(
    `SELECT queryid::text, split_part(ltrim(query),' ',1) AS command, sum(calls)::float AS calls, sum(total_exec_time)::float AS execute_ms, sum(total_plan_time)::float AS plan_ms, sum(rows)::float AS rows, sum(blk_read_time)::float AS read_ms, sum(blk_write_time)::float AS write_ms, sum(shared_blks_read)::float AS shared_reads, sum(shared_blks_hit)::float AS shared_hits, sum(temp_blks_written)::float AS temp_writes FROM pg_stat_statements WHERE userid<>(SELECT usesysid FROM pg_user WHERE usename=current_user) OR query NOT LIKE '%pg_stat_%' GROUP BY queryid,split_part(ltrim(query),' ',1) ORDER BY execute_ms DESC`,
  );
  const info = await db.query("SELECT * FROM pg_stat_statements_info");
  const end = {
    time_ms: Date.now(),
    cgroup: cgroup(),
    postgres: await dockerStats(),
    result,
    sampler_error: error?.message,
  };
  writeFileSync(
    join(directory, "system-summary.json"),
    JSON.stringify({
      configuration,
      metadata_cache_file: (() => {
        if (!process.env.MINIFLARE_CACHE_DIR) return null;
        const bytes = readFileSync(
          join(process.env.MINIFLARE_CACHE_DIR, "cf.json"),
        );
        JSON.parse(bytes.toString());
        return {
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        };
      })(),
      start,
      end,
      processes: [...processes.values()].map((p) => ({
        ...p,
        observed_cpu_us: (Math.max(0, p.max - p.initial) * 1e6) / hz,
      })),
      statements: statements.rows,
      statement_info: info.rows,
      caveats: [
        "Process CPU sampling every250ms is a lower bound for short-lived processes",
        "Process RSS includes shared pages; use cgroup memory for total",
        "HTTP/database/CPU times overlap and must not be added as wall time",
      ],
    }),
  );
  emit("system.end", end);
} finally {
  await db.end();
}
if (error) throw error;
process.exitCode = result.code ?? 1;
