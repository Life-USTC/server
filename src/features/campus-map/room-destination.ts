export function roomDestination(code: string, date?: string | null) {
  const room = code.trim();
  return {
    room,
    name: room,
    href: `/campus/map?room=${encodeURIComponent(room)}${date ? `&date=${encodeURIComponent(date)}` : ""}`,
  };
}
