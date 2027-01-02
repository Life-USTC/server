import { logAppEvent } from "@/lib/log/app-logger";
import {
  getCloudflareOtlp,
  getCloudflareRuntimeTaskScheduler,
} from "@/lib/ports/runtime";
import type { analysisProblem } from "./analysis-problem";
import { type AgentMeter, FLASH } from "./meter";
import {
  chatContent,
  toolContent,
  traceIdentifier,
} from "./run-telemetry-content";

const purposes = new Set([
  "publication",
  "web",
  "channel",
  "qq_chat",
  "qq_compact",
  "qq_inspect",
  "qq_ocr",
  "qq_asr",
  "qq_file",
]);
const models = new Set([
  FLASH,
  "deepseek-ocr",
  "deepseek-asr",
  "deepseek-file",
]);
const tools = new Set([
  "deepseek-ocr",
  "deepseek-asr",
  "deepseek-file",
  "search_activities",
  "search_events",
  "search_items",
  "search_news",
  "read_news",
  "my_calendar",
  "my_todos",
  "search_bot_commands",
  "run_bot_command",
  "get_current_time",
  "search_campus_tools",
  "call_campus_tool",
  "lookup_typst_docs",
  "render_typst",
  "inspect_image",
]);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const knownProblems =
  /^(?:timeout|aborted|provider|unverified_evidence|unverified_event|unverified_relation|invalid_schedule|missing_lookup|tool_arguments|invalid_schema|invalid_json|analysis|(?:summary|intent|tags|highlights|items)_(?:limit|invalid))$/u;
const agentName = "life-ustc";

type Run = {
  id: string;
  purpose: string;
  version: number;
  start: Date;
  end: Date;
  status: "complete" | "failed";
  problem?: ReturnType<typeof analysisProblem>;
  meter: AgentMeter;
};

function spanId() {
  return crypto.randomUUID().replaceAll("-", "").slice(16);
}

function attributes(fields: Record<string, number | string | undefined>) {
  return Object.entries(fields).flatMap(([key, value]) =>
    value === undefined
      ? []
      : [
          {
            key,
            value:
              typeof value === "number"
                ? { intValue: String(value) }
                : { stringValue: value },
          },
        ],
  );
}

function safeProblem(problem?: string) {
  if (!problem) return;
  return knownProblems.test(problem) ? problem : "unknown";
}

function tracePayload(run: Run, purpose: string) {
  const traceId = run.id.replaceAll("-", "").toLowerCase();
  const rootId = spanId();
  const article =
    purpose === "publication" || purpose === "channel"
      ? run.meter.publicArticle
      : undefined;
  const articleId = traceIdentifier(article?.id);
  const revisionId = traceIdentifier(article?.revisionId);
  const captureContent = articleId && revisionId && article?.captureContent;
  const identity = {
    "gen_ai.agent.name": agentName,
    "gen_ai.agent.id": agentName,
    "gen_ai.conversation.id": run.id,
  };
  const nanos = (ms: number) => `${Math.trunc(ms)}000000`;
  const runSpan = {
    traceId,
    spanId: rootId,
    name: `invoke_agent ${agentName}`,
    kind: 1,
    startTimeUnixNano: nanos(+run.start),
    endTimeUnixNano: nanos(+run.end),
    status: { code: run.status === "complete" ? 1 : 2 },
    attributes: attributes({
      "gen_ai.operation.name": "invoke_agent",
      "gen_ai.agent.version": String(run.version),
      "life_ustc.agent.purpose": purpose,
      "life_ustc.publication.id": articleId,
      "life_ustc.publication.revision_id": revisionId,
      "error.type": safeProblem(run.problem),
      ...identity,
    }),
  };
  const steps = (run.meter.steps ?? []).slice(0, 32).map((step) => {
    const chat = step.operation === "chat";
    const names = chat ? models : tools;
    const name = names.has(step.name) ? step.name : "unknown";
    const error = safeProblem(step.error);
    return {
      traceId,
      spanId: spanId(),
      parentSpanId: rootId,
      name: `${step.operation} ${name}`,
      kind: chat ? 3 : 1,
      startTimeUnixNano: nanos(step.start),
      endTimeUnixNano: nanos(step.end),
      status: { code: error ? 2 : 1 },
      attributes: attributes({
        "gen_ai.operation.name": step.operation,
        "error.type": error,
        ...identity,
        ...(chat
          ? {
              "gen_ai.provider.name": "deepseek",
              "gen_ai.request.model": name,
              "gen_ai.response.model": error ? undefined : name,
              "gen_ai.usage.input_tokens": step.usage?.input,
              "gen_ai.usage.cache_read.input_tokens": step.usage?.cached,
              "gen_ai.usage.output_tokens": step.usage?.output,
              "cloudflare.ai_gateway.log.id": traceIdentifier(
                step.gatewayLogId,
              ),
              ...(captureContent && name === FLASH && step.chat
                ? chatContent(step.chat)
                : {}),
            }
          : {
              "gen_ai.tool.name": name,
              ...(captureContent && step.tool
                ? toolContent(name, step.tool)
                : {}),
            }),
      }),
    };
  });
  return {
    resourceSpans: [
      {
        resource: { attributes: attributes({ "service.name": agentName }) },
        scopeSpans: [
          { scope: { name: "life-ustc.agent" }, spans: [runSpan, ...steps] },
        ],
      },
    ],
  };
}

// Console logs never contain Activity content. Agent Tracing can capture it
// for an explicitly enabled public article run.
export function recordAgentRun(run: Run) {
  const { id, meter, start, end, status, problem } = run;
  if (!uuid.test(id)) return;
  const purpose = purposes.has(run.purpose) ? run.purpose : "other";
  const metadata = {
    purpose,
    model: models.has(meter.model) ? meter.model : "unknown",
    version: run.version,
    elapsedMs: Math.max(0, +end - +start),
    inputTokens: meter.usage.input,
    cachedTokens: meter.usage.cached,
    outputTokens: meter.usage.output,
    tools: meter.trace.slice(0, 20).filter((name) => tools.has(name)),
    status,
    problem: safeProblem(problem),
  };

  try {
    logAppEvent("info", "agent.run.finish", { runId: id, ...metadata });
    const otlp = getCloudflareOtlp();
    const schedule = getCloudflareRuntimeTaskScheduler();
    if (!otlp || !schedule) return;
    const payload = tracePayload(run, purpose);
    schedule(
      Promise.resolve()
        .then(() => otlp.ingest(payload))
        .then(async (response) => {
          if (!response.ok)
            logAppEvent("warn", "agent.trace.export_failed", {
              status: response.status,
            });
          await response.body?.cancel();
        })
        .catch(() => logAppEvent("warn", "agent.trace.export_failed")),
    );
  } catch {
    // Observability cannot affect the result of a model run.
  }
}
