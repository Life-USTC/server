type ByteRange = { offset: number; length: number };

export function publicationMediaRange(
  header: string | null,
  size: number,
): ByteRange | "unsatisfiable" | null {
  const parts = /^bytes=(\d*)-(\d*)$/i.exec(header ?? "");
  if (!parts || (!parts[1] && !parts[2])) return null;

  if (!parts[1]) {
    const length = Math.min(Number(parts[2]), size);
    return length ? { offset: size - length, length } : "unsatisfiable";
  }

  // Only offsets below the manifest size are used. Unbounded decimal values
  // therefore either clamp to the end of the object or miss it entirely.
  const offset = Number(parts[1]);
  const end = parts[2] ? Number(parts[2]) : Infinity;
  if (end < offset) return null;
  if (offset >= size) return "unsatisfiable";
  return { offset, length: Math.min(end + 1, size) - offset };
}
