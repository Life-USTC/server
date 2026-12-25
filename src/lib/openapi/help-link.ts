export function helpHref(path: string) {
  return path === "/api" ? path : `/api?help=${encodeURIComponent(path)}`;
}

// Only use static route IDs. Request URLs can contain calendar credentials.
export function apiHelpLink(route: string | null) {
  if (
    !route ||
    route === "/api/[...path]" ||
    route === "/api/auth/[...auth]" ||
    route === "/api/auth/error" ||
    route.startsWith("/api/docs")
  ) {
    return '</api>; rel="service-doc"';
  }
  const template = route.replace(/\[(?:\.\.\.)?(\w+)\]/g, "{$1}");
  return `<${helpHref(template)}>; rel="service-doc"`;
}
