export interface TodoSource {
  owner: string;
  title: string;
  href: string;
  times: string[];
}

// Require an explicit year and minute. Reject normalized impossible dates.
export function sourceTimes(text: string) {
  const result = new Set<string>();
  for (const [, year, month, day, hour, minute] of text.matchAll(
    /(?<!\d)(20\d\d)\s*[-年/.]\s*(\d{1,2})\s*[-月/.]\s*(\d{1,2})(?:\s*日\s*|\s+)([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/g,
  )) {
    const value =
      year +
      "-" +
      month.padStart(2, "0") +
      "-" +
      day.padStart(2, "0") +
      "T" +
      hour.padStart(2, "0") +
      ":" +
      minute;
    const date = new Date(value + ":00Z");
    if (Number.isFinite(+date) && date.toISOString().slice(0, 16) === value)
      result.add(value);
    if (result.size >= 12) break;
  }
  return [...result];
}
