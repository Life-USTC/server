// Parse once on the platform. The editor shares the syntax check and the
// database receives bounded, ordered sets, never executable user input.
export const cronMaxLength = 256;
const months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
const weekdays = "SUN MON TUE WED THU FRI SAT".split(" ");

function values(
  field: string,
  min: number,
  max: number,
  names?: readonly string[],
): number[] | null {
  function number(value: string) {
    if (/^[0-9]{1,2}$/.test(value)) return Number(value);
    const index = names?.indexOf(value.toUpperCase()) ?? -1;
    return index < 0 ? -1 : index + min;
  }
  const selected = new Set<number>();
  for (const item of field.split(",")) {
    const match =
      /^(\*|[a-zA-Z]{3}|\d{1,2})(?:-([a-zA-Z]{3}|\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(
        item,
      );
    if (!match) return null;
    const [, start, end, step] = match;
    const stride = step === undefined ? 1 : Number(step);
    if (!stride || stride > max - min + 1) return null;
    if (start === "*" && end) return null;
    const first = start === "*" ? min : number(start);
    const last = end ? number(end) : start === "*" || step ? max : first;
    if (first < min || first > last || last > max) return null;
    for (let i = first; i <= last; i += stride) {
      // Both 0 and 7 denote Sunday.
      selected.add(names === weekdays && i === 7 ? 0 : i);
    }
  }
  return [...selected].sort((a, b) => a - b);
}

export function parseReminderCron(raw: string) {
  if (raw.length > cronMaxLength || /[^\t -~]/.test(raw)) return null;
  const expression = raw.trim().replace(/[ \t]+/g, " ");
  const fields = expression.split(" ");
  if (fields.length !== 5) return null;
  const minutes = values(fields[0], 0, 59);
  const hours = values(fields[1], 0, 23);
  const days = values(fields[2], 1, 31);
  const selectedMonths = values(fields[3], 1, 12, months);
  const selectedWeekdays = values(fields[4], 0, 7, weekdays);
  if (!minutes || !hours || !days || !selectedMonths || !selectedWeekdays)
    return null;
  // In traditional cron either restricted day field may match. A star
  // (including */n) instead intersects with the other day field.
  const eitherDay = !fields[2].startsWith("*") && !fields[4].startsWith("*");
  const monthLengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    !eitherDay &&
    selectedMonths.every((month) => days[0] > monthLengths[month - 1])
  )
    return null;
  return {
    expression,
    minutes,
    hours,
    days,
    months: selectedMonths,
    weekdays: selectedWeekdays,
    eitherDay,
  };
}
