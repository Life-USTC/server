function toDateKey(value: Date | string | null) {
  return (value instanceof Date ? value.toISOString() : value)?.slice(0, 10);
}

export function isBusVersionEffectiveOn(
  version: {
    effectiveFrom: Date | string | null;
    effectiveUntil: Date | string | null;
  },
  dateKey: string,
) {
  const from = toDateKey(version.effectiveFrom);
  const until = toDateKey(version.effectiveUntil);
  if (from && dateKey < from) return false;
  if (until && dateKey > until) return false;
  return true;
}
