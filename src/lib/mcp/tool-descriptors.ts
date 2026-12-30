import type {
  CallToolResult,
  McpServer,
  ServerContext,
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
import { COMMON_OUTPUT_SHAPE } from "./tool-output-schemas/builders";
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

type ToolInput = StandardSchemaWithJSON | Record<string, z.ZodType>;

type ToolArgs<Input extends ToolInput> = Input extends StandardSchemaWithJSON
  ? StandardSchemaWithJSON.InferOutput<Input>
  : {
      [Key in keyof Input]: Input[Key] extends z.ZodType
        ? z.output<Input[Key]>
        : never;
    };

type ToolConfig<Input extends ToolInput> = {
  title?: string;
  description: string;
  inputSchema: Input;
  annotations?: ToolAnnotations;
  _meta?: Record<string, unknown>;
};

type ToolHandler<Args> = (
  args: Args,
  extra: ServerContext,
) => CallToolResult | Promise<CallToolResult>;

export type McpToolRegistrar = {
  registerTool<Input extends ToolInput>(
    name: string,
    config: ToolConfig<Input>,
    handler: ToolHandler<ToolArgs<Input>>,
  ): void;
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

const registeredToolCounts = new WeakMap<McpServer, number>();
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

function memoizeInputJsonSchema(
  schema: StandardSchemaWithJSON,
): StandardSchemaWithJSON {
  const standard = schema["~standard"];
  const byTarget = new Map<
    string,
    ReturnType<typeof standard.jsonSchema.input>
  >();
  return {
    "~standard": {
      ...standard,
      jsonSchema: {
        output: standard.jsonSchema.output,
        input(options) {
          const cached = byTarget.get(options.target);
          if (cached) return cached;
          const json = standard.jsonSchema.input(options);
          byTarget.set(options.target, json);
          return json;
        },
      },
    },
  };
}

function prepareMcpTool<Input extends ToolInput>(
  name: string,
  config: ToolConfig<Input>,
  callback: ToolHandler<ToolArgs<Input>>,
) {
  const isPublic = isPublicMcpTool(name);
  const scopes = getRequiredMcpScopes(name);
  if (!isPublic && scopes.length === 0) scopes.push(...PUBLIC_REST_SCOPES);
  const isWrite = !isPublic && scopes.some((scope) => scope.endsWith(":write"));
  const title = name
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  const securitySchemes: ToolSecurityScheme[] = isPublic
    ? [{ type: "noauth" }]
    : [{ type: "oauth2", scopes }];
  const input = config.inputSchema;
  const mergedConfig = {
    ...config,
    title: config.title ?? title,
    inputSchema: memoizeInputJsonSchema(
      "~standard" in input
        ? (input as StandardSchemaWithJSON)
        : z.object(input),
    ),
    outputSchema: withCompactOutputSchema(getMcpToolOutputSchema(name)),
    annotations: {
      title,
      readOnlyHint: !isWrite,
      destructiveHint:
        isWrite &&
        DESTRUCTIVE_WRITE_SUFFIXES.some((suffix) => name.endsWith(suffix)),
      openWorldHint: isWrite && OPEN_WORLD_WRITE_TOOLS.has(name),
      ...config.annotations,
    },
    _meta: {
      ...config._meta,
      securitySchemes: config._meta?.securitySchemes ?? securitySchemes,
    },
  };
  const handler: ToolHandler<unknown> = async (args, extra) => {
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
              const result = await callback(args as ToolArgs<Input>, extra);
              validatingOutput = true;
              const mode =
                isRecord(args) && args.mode === "full" ? "full" : "default";
              const validationSchema = getMcpToolOutputSchemaForMode(
                name,
                mode,
              );
              if (!isRecord(result) || !isRecord(result.structuredContent)) {
                throw new TypeError("MCP tools must return structured content");
              }
              const output = mcpTimeOutput(validationSchema, mode);
              const payload = z.parse(output.schema, result.structuredContent);
              if (!isRecord(payload) || typeof payload.success !== "boolean") {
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
              const challenge = result._meta?.["mcp/www_authenticate"];
              return {
                ...(payload.success ? {} : { isError: true }),
                ...(!payload.success &&
                  Array.isArray(challenge) &&
                  challenge.every((value) => typeof value === "string") && {
                    _meta: { "mcp/www_authenticate": challenge },
                  }),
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
  };

  return { mergedConfig, handler };
}

export function createMcpToolRegistry(
  declareTools: (registrar: McpToolRegistrar) => void,
) {
  const register = new Map<string, (server: McpServer) => void>();
  declareTools({
    registerTool(name, config, handler) {
      if (register.has(name)) throw new Error(`Duplicate MCP tool: ${name}`);
      let tool: ReturnType<typeof prepareMcpTool> | undefined;
      register.set(name, (server) => {
        tool ??= prepareMcpTool(name, config, handler);
        server.registerTool(name, tool.mergedConfig, tool.handler);
      });
    },
  });
  assertRegisteredMcpToolMetadata(new Set(register.keys()));

  return (server: McpServer, onlyTool?: string) => {
    const selected =
      onlyTool === undefined ? undefined : register.get(onlyTool);
    if (selected) selected(server);
    else for (const registerTool of register.values()) registerTool(server);
    // This is the advertised catalog size, even when a request needs one tool.
    registeredToolCounts.set(server, register.size);
  };
}

export function getRegisteredMcpToolCount(server: McpServer) {
  return registeredToolCounts.get(server);
}

function assertRegisteredMcpToolMetadata(names: Set<string>) {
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
