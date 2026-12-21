export const ROOM_CODE_MAX_LENGTH = 64;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export function roomHref(code: string) {
  return `/catalog/rooms/${encodeURIComponent(code.trim())}`;
}

export function normalizeRoomCode(value: string) {
  return value.normalize("NFKC").toUpperCase();
}

/** Location fields may contain a room code or a free-text venue. */
export function roomCodeFromLocation(location: string | null | undefined) {
  const raw = location?.trim();
  if (!raw || raw.length > ROOM_CODE_MAX_LENGTH) return null;
  const code = normalizeRoomCode(raw);
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

// Some English venue names retain only the room numbers, e.g. "516 519".
export function venueLabel(location: string, label?: string) {
  const name = label?.trim();
  if (!name || name === location) return location;
  if (!location.endsWith(name)) return name;
  const prefix = location.slice(0, -name.length);
  return /\p{L}/u.test(prefix) && !/\p{Nd}$/u.test(prefix) ? location : name;
}
