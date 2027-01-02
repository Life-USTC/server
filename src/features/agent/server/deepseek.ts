import * as z from "zod";
import { getOptionalTrimmedEnv } from "@/app-env";
import { getCloudflareAiGatewayFetch } from "@/lib/ports/runtime";
import type { AgentMeter } from "./meter";

// DeepSeek strict functions require closed objects with all keys present.
// Optional article/tool fields are nullable. Keep length and calendar checks
// in Zod since the provider only implements a subset of JSON Schema.
export function strictParameters(parameters: z.ZodObject) {
  const schema = z.toJSONSchema(parameters, {
    override({ jsonSchema: node }) {
      if (node.type === "object" && node.properties) {
        node.required = Object.keys(node.properties);
        node.additionalProperties = false;
      }
      if (node.format === "date" || node.format === "time") {
        delete node.format;
        delete node.pattern;
      }
      delete node.minLength;
      delete node.maxLength;
      delete node.minItems;
      delete node.maxItems;
    },
  });
  delete schema.$schema;
  return schema;
}

export function requestCompletion(
  {
    key,
    signal,
    meter,
    output,
    transport,
  }: {
    key: string;
    signal: AbortSignal;
    meter: AgentMeter;
    output?: { name: string };
    transport?: typeof fetch;
  },
  body: string,
) {
  const init = {
    method: "POST",
    redirect: "manual",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body,
  } satisfies RequestInit;
  const article = meter.publicArticle;
  const endpoint = output ? "beta/chat/completions" : "chat/completions";
  const gateway = article && getOptionalTrimmedEnv("PUBLICATION_AI_GATEWAY_ID");
  if (!gateway || !article || transport)
    return (transport ?? fetch)(`https://api.deepseek.com/${endpoint}`, init);

  // The binding authenticates the Worker. Only DeepSeek's provider header
  // carries a key. Never retry a billed request on the direct endpoint.
  const send = getCloudflareAiGatewayFetch();
  if (!send || !/^[a-z0-9-]{1,64}$/.test(gateway))
    throw Error("provider failure");
  article.gatewayRequests = (article.gatewayRequests ?? 0) + 1;
  return send(
    `https://workers-binding.ai/ai-gateway/gateways/${gateway}/deepseek/${endpoint}`,
    {
      ...init,
      headers: {
        ...init.headers,
        "cf-aig-skip-cache": "true",
        "cf-aig-max-attempts": "1",
        "cf-aig-no-wholesale": "true",
        "cf-aig-collect-log": "true",
        "cf-aig-collect-log-payload": String(article.captureContent),
        "cf-aig-metadata": JSON.stringify({
          trace_id: meter.runId?.replaceAll("-", "").toLowerCase(),
          publication_id: article.id,
          revision_id: article.revisionId,
          round: article.gatewayRequests,
          ...(output?.name === "transcribe_schedule" && { stage: output.name }),
        }),
      },
    },
  );
}
