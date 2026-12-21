export function normalizeEtag(etag: string) {
  const trimmed = etag.trim();
  if (trimmed.startsWith('W/"') || trimmed.startsWith('"')) return trimmed;
  return `"${trimmed.replaceAll('"', "")}"`;
}

export function requestMatchesEtag(request: Request, etag: string) {
  const value = request.headers.get("If-None-Match");
  if (!value) return false;
  return value.split(",").some((candidate) => {
    const normalized = candidate.trim().replace(/^W\//, "");
    return normalized === "*" || normalized === etag;
  });
}

// Pass only a valid validator to R2, never unrelated client conditions.
export function revalidationOptions(request: Request) {
  const condition = request.headers.get("If-None-Match");
  const validCondition =
    condition &&
    /^(?:\*|(?:W\/)?"[^"\s,]*"(?:\s*,\s*(?:W\/)?"[^"\s,]*")*)$/.test(condition);
  return validCondition
    ? { onlyIf: new Headers({ "If-None-Match": condition }) }
    : undefined;
}
