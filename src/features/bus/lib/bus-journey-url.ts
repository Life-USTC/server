export function busJourneyHref(from: number, to: number, map = false) {
  const path = map ? "/catalog/bus/map" : "/catalog/bus";
  return `${path}?from=${from}&to=${to}`;
}

export function busViewHref(
  journey: { from: number; to: number } | null,
  timetable: boolean,
  map = false,
) {
  const path = journey
    ? busJourneyHref(journey.from, journey.to, map)
    : map
      ? "/catalog/bus/map"
      : "/catalog/bus";
  return timetable ? `${path}${journey ? "&" : "?"}view=timetable` : path;
}

export function readBusJourney(params: Pick<URLSearchParams, "getAll">) {
  const parse = (name: string) => {
    const values = params.getAll(name);
    return values.length === 1 && /^[1-9]\d*$/.test(values[0])
      ? Number(values[0])
      : NaN;
  };
  const from = parse("from");
  const to = parse("to");
  return Number.isSafeInteger(from) && Number.isSafeInteger(to) && from !== to
    ? { from, to }
    : null;
}
