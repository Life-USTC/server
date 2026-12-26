export const FLASH = "deepseek-flash";
export function createMeter(model = FLASH) {
  return {
    model,
    trace: [] as string[],
    usage: { input: 0, cached: 0, output: 0 },
  };
}
export type AgentMeter = ReturnType<typeof createMeter>;
