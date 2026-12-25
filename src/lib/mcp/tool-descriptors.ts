import type {
  McpServer,
  StandardSchemaWithJSON,
  ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { isRecord } from "@/lib/is-record";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { writeMcpToolAnalytics } from "@/lib/metrics/analytics-engine";
import type { ToolExecutionOutcome } from "@/lib/metrics/usage-points";
import { PUBLIC_REST_SCOPES } from "@/lib/oauth/scope-registry";
import { campusTimeHint, mcpTimeOutput } from "./campus-time-output";
import { observeMcpFeature } from "./feature-observability";
import {
  getMcpToolOutputSchema,
  getMcpToolOutputSchemaForMode,
  getMcpToolOutputSchemaNames,
  hasMcpToolOutputSchema,
  type McpToolOutputSchema,
} from "./tool-output-schemas";
import { COMMON_OUTPUT_SHAPE } from "./tool-output-schemas/shared";
import {
  getExplicitMcpToolScopeNames,
  getRequiredMcpScopes,
  hasExplicitMcpToolScopes,
  isPublicMcpTool,
} from "./tool-scopes";

type ToolSecurityScheme =
  | { type: "noauth" }
  | {
      type: "oauth2";
      scopes: string[];
    };

type ToolDescriptorDefaults = {
  title: string;
  outputSchema: McpToolOutputSchema;
  annotations: ToolAnnotations;
  securitySchemes: ToolSecurityScheme[];
  _meta: {
    securitySchemes: ToolSecurityScheme[];
  };
};

const OPEN_WORLD_WRITE_TOOLS = new Set([
  "community_comment_reaction_add",
  "community_comment_create",
  "community_section_homework_create",
  "community_section_homework_delete",
  "community_comment_delete",
  "community_comment_reaction_remove",
  "community_section_homework_update",
  "community_comment_update",
  "community_description_set",
]);

const DESTRUCTIVE_WRITE_SUFFIXES = [
  "_delete",
  "_remove",
  "_rename",
  "_set",
  "_update",
];

const registeredToolNames = new WeakMap<McpServer, Set<string>>();
const advertisedOutputSchemas = new WeakMap<
  McpToolOutputSchema,
  StandardSchemaWithJSON
>();

function withCompactOutputSchema(
  schema: McpToolOutputSchema,
): StandardSchemaWithJSON {
  const cached = advertisedOutputSchemas.get(schema);
  if (cached) return cached;

  if (!(schema instanceof z.ZodObject)) {
    throw new TypeError("Expected an MCP tool output schema object");
  }
  const { schema: projected } = mcpTimeOutput(
    schema.extend({
      timeHint: z.string().optional(),
      // An empty JSON Schema already accepts every JSON value. Avoid repeating
      // the recursive JSON definition in each tool listing, keeping z.json()
      // for runtime validation and domain-specific result fields unchanged.
      ...(schema.shape.result === COMMON_OUTPUT_SHAPE.result
        ? { result: z.unknown().optional() }
        : {}),
    }),
    "advertised",
  );
  const standard = (projected as z.ZodType)["~standard"];
  let output: ReturnType<typeof standard.jsonSchema.output> | undefined;
  const advertised: StandardSchemaWithJSON = {
    "~standard": {
      ...standard,
      jsonSchema: {
        input: standard.jsonSchema.input,
        // Reuse repeated domain schemas within each tool's JSON Schema document.
        output: () => (output ??= z.toJSONSchema(projected, { reused: "ref" })),
      },
    },
  };
  advertisedOutputSchemas.set(schema, advertised);
  return advertised;
}

function humanizeToolName(name: string) {
  return name
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function isWriteScope(scope: string) {
  return scope.endsWith(":write");
}

function isDestructiveWriteTool(name: string) {
  return DESTRUCTIVE_WRITE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

export function getMcpToolDescriptorDefaults(
  name: string,
): ToolDescriptorDefaults {
  const isPublic = isPublicMcpTool(name);
  const requiredScopes = getRequiredMcpScopes(name);
  const scopes =
    requiredScopes.length > 0 ? requiredScopes : [...PUBLIC_REST_SCOPES];
  const isWrite = !isPublic && scopes.some(isWriteScope);
  const title = humanizeToolName(name);
  const securitySchemes: ToolSecurityScheme[] = isPublic
    ? [{ type: "noauth" }]
    : [{ type: "oauth2", scopes }];

  return {
    title,
    outputSchema: getMcpToolOutputSchema(name),
    annotations: {
      title,
      readOnlyHint: !isWrite,
      destructiveHint: isWrite && isDestructiveWriteTool(name),
      openWorldHint: isWrite && OPEN_WORLD_WRITE_TOOLS.has(name),
    },
    securitySchemes,
    _meta: {
      securitySchemes,
    },
  };
}

export function installMcpToolDescriptorDefaults(server: McpServer) {
  const registerTool = server.registerTool.bind(server);
  const names = new Set<string>();
  registeredToolNames.set(server, names);

  server.registerTool = ((
    ...[name, config, callback]: Parameters<McpServer["registerTool"]>
  ) => {
    const defaults = getMcpToolDescriptorDefaults(name);
    const hasExplicitOutputSchema = config.outputSchema !== undefined;
    const outputSchema = (config.outputSchema ??
      defaults.outputSchema) as McpToolOutputSchema;
    const mergedConfig = {
      ...config,
      title: config.title ?? defaults.title,
      outputSchema: withCompactOutputSchema(outputSchema),
      annotations: {
        ...defaults.annotations,
        ...config.annotations,
      },
      _meta: {
        ...defaults._meta,
        ...config._meta,
        securitySchemes:
          config._meta?.securitySchemes ?? defaults.securitySchemes,
      },
    } as unknown as typeof config;

    const validatedCallback = (async (args: unknown, extra: unknown) => {
      let validatingOutput = false;
      return runCloudflareTraceSpan(
        "mcp.tool",
        { "gen_ai.tool.name": name },
        async (span) => {
          const started = monotonicNowMs();
          let outcome: ToolExecutionOutcome = "handler_error";
          try {
            return await observeMcpFeature(
              name,
              args,
              extra,
              async () => {
                const result = await (
                  callback as unknown as (
                    args: unknown,
                    extra: unknown,
                  ) => unknown | Promise<unknown>
                )(args, extra);
                validatingOutput = true;
                const mode =
                  isRecord(args) && args.mode === "full" ? "full" : "default";
                const validationSchema = hasExplicitOutputSchema
                  ? outputSchema
                  : getMcpToolOutputSchemaForMode(name, mode);
                if (!isRecord(result) || !isRecord(result.structuredContent)) {
                  throw new TypeError(
                    "MCP tools must return structured content",
                  );
                }
                const output = mcpTimeOutput(validationSchema, mode);
                const payload = z.parse(
                  output.schema,
                  result.structuredContent,
                );
                if (
                  !isRecord(payload) ||
                  typeof payload.success !== "boolean"
                ) {
                  throw new TypeError("MCP tool result must include success");
                }
                const structuredContent =
                  payload.success && output.campusTime
                    ? {
                        ...payload,
                        timeHint: campusTimeHint(
                          isRecord(args) ? args.locale : undefined,
                        ),
                      }
                    : payload;
                validatingOutput = false;
                outcome = payload.success ? "success" : "tool_error";
                return {
                  ...(payload.success ? {} : { isError: true }),
                  structuredContent,
                  content: [
                    { type: "text", text: JSON.stringify(structuredContent) },
                  ],
                };
              },
              () => validatingOutput,
            );
          } catch (error) {
            outcome = validatingOutput ? "invalid_output" : "handler_error";
            throw error;
          } finally {
            span?.setAttribute("mcp.tool.outcome", outcome);
            writeMcpToolAnalytics(name, outcome, elapsedMs(started));
          }
        },
      );
    }) as unknown as typeof callback;

    const registered = registerTool(name, mergedConfig, validatedCallback);
    names.add(name);
    return registered;
  }) as typeof server.registerTool;
}

export function getRegisteredMcpToolCount(server: McpServer) {
  return registeredToolNames.get(server)?.size;
}

export function assertRegisteredMcpToolMetadata(server: McpServer) {
  const names = registeredToolNames.get(server);
  if (!names) {
    throw new Error("MCP descriptor defaults must be installed before tools");
  }

  const missingScopes = Array.from(names).filter(
    (name) => !hasExplicitMcpToolScopes(name),
  );
  const missingOutputSchemas = Array.from(names).filter(
    (name) => !hasMcpToolOutputSchema(name),
  );
  const unregisteredScopes = getExplicitMcpToolScopeNames().filter(
    (name) => !names.has(name),
  );
  const unregisteredOutputSchemas = getMcpToolOutputSchemaNames().filter(
    (name) => !names.has(name),
  );
  if (
    missingScopes.length === 0 &&
    missingOutputSchemas.length === 0 &&
    unregisteredScopes.length === 0 &&
    unregisteredOutputSchemas.length === 0
  ) {
    return;
  }

  const details = [
    missingScopes.length > 0
      ? `scope metadata: ${missingScopes.sort().join(", ")}`
      : null,
    missingOutputSchemas.length > 0
      ? `output schemas: ${missingOutputSchemas.sort().join(", ")}`
      : null,
    unregisteredScopes.length > 0
      ? `unregistered scope metadata: ${unregisteredScopes.sort().join(", ")}`
      : null,
    unregisteredOutputSchemas.length > 0
      ? `unregistered output schemas: ${unregisteredOutputSchemas.sort().join(", ")}`
      : null,
  ].filter(Boolean);
  throw new Error(`Registered MCP tools are missing ${details.join("; ")}`);
}
