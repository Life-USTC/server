// Young's native codes identify the five education modules. The separate
// category field distinguishes one-off activities from series.
export const youngModules = [
  { code: "d", short: "德", label: "德育" },
  { code: "z", short: "智", label: "智育" },
  { code: "t", short: "体", label: "体育" },
  { code: "m", short: "美", label: "美育" },
  { code: "l", short: "劳", label: "劳育" },
] as const;

export function matchYoungModule(value: string) {
  return youngModules.find(
    ({ code, short, label }) =>
      value === code || value === short || value === label,
  );
}

export function youngModuleLabel(code: string | null, label: string | null) {
  // Keep unfamiliar source codes and labels intact. Only fall back to a
  // legacy label for records that have no native code.
  if (code)
    return youngModules.find((item) => item.code === code)?.label ?? label;
  return label ? (matchYoungModule(label)?.label ?? label) : label;
}
