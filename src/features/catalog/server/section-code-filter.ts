/** Use equality for catalog codes. Underscores are literal, including in previews. */
export function catalogCodeFilter(codes: string[]) {
  return { in: codes, mode: "insensitive" as const };
}

export function catalogCodeKey(code: string) {
  return code.trim().toUpperCase();
}
