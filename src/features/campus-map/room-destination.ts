export function roomDestination(code: string) {
  const room = code.trim();
  return {
    room,
    name: room,
    href: `/campus/map?room=${encodeURIComponent(room)}`,
  };
}
