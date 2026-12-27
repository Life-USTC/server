import type { AuthInfo } from "@modelcontextprotocol/server";
import type { z } from "zod";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { getUserId } from "./helper-auth";
import { jsonToolResult } from "./helper-results";
import type { mcpModeInputSchema } from "./helper-schemas";

type Inputs = Record<string, z.ZodType> & { mode: typeof mcpModeInputSchema };

type Fields<Input extends Inputs> = Omit<
  { [Field in keyof Input]: z.output<Input[Field]> },
  "mode"
>;

/** Adapt an owner's service to a tool. Transport scope policy stays in the registry. */
export function ownedJsonTools(
  server: McpToolRegistrar,
  mapError?: (error: unknown) => Record<string, unknown> | undefined,
) {
  return function register<Input extends Inputs>(
    name: string,
    description: string,
    inputSchema: Input,
    run: (userId: string, fields: Fields<Input>, auth?: AuthInfo) => unknown,
  ) {
    server.registerTool(
      name,
      { description, inputSchema },
      async (args, extra) => {
        const { mode, ...fields } = args;
        const auth = extra.http?.authInfo;
        try {
          return jsonToolResult(
            await run(getUserId(auth), fields as Fields<Input>, auth),
            {
              mode,
            },
          );
        } catch (error) {
          const result = mapError?.(error);
          if (!result) throw error;
          return jsonToolResult(result, { mode });
        }
      },
    );
  };
}
