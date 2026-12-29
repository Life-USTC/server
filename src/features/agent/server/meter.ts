import { analysisProblem } from "./analysis-problem";

export const FLASH = "deepseek-flash";
type TokenUsage = { input: number; cached: number; output: number };

export type AgentStep = {
  operation: "chat" | "execute_tool";
  name: string;
  start: number;
  end: number;
  error?: string;
  usage?: TokenUsage;
  gatewayLogId?: string;
  chat?: {
    request: string;
    message?: {
      content: string | null;
      tool_calls?: {
        id: string;
        function: { name: string; arguments: string };
      }[];
    };
    finishReason?: string;
  };
  tool?: { id: string; arguments: string; result?: string };
};

export type AgentMeter = {
  runId?: string;
  publicArticle?: {
    id: string;
    revisionId: string;
    captureContent: boolean;
    gatewayRequests?: number;
  };
  model: string;
  trace: string[];
  usage: TokenUsage;
  steps?: AgentStep[];
};

export function createMeter(model = FLASH): AgentMeter {
  return {
    model,
    trace: [],
    usage: { input: 0, cached: 0, output: 0 },
  };
}

export async function measureTool<T>(
  meter: AgentMeter,
  name: string,
  execute: () => Promise<T>,
  tool?: AgentStep["tool"],
) {
  meter.trace.push(name);
  if (!meter.steps) return execute();
  const start = Date.now();
  let problem: string | undefined;
  try {
    return await execute();
  } catch (error) {
    problem = analysisProblem(error);
    throw error;
  } finally {
    meter.steps.push({
      operation: "execute_tool",
      name,
      start,
      end: Math.max(start, Date.now()),
      ...(problem && { error: problem }),
      ...(tool && { tool }),
    });
  }
}
