const organizationFilterPrefix = "school:";

export function youngOrganizationFilter(sourceId: string): string {
  return organizationFilterPrefix + encodeURIComponent(sourceId);
}

export function youngOrganizationSourceId(filter: string): string | null {
  if (!filter.startsWith(organizationFilterPrefix)) return null;
  try {
    return decodeURIComponent(filter.slice(organizationFilterPrefix.length));
  } catch {
    return "";
  }
}

export function youngOrganizationEventsHref(sourceId: string): string {
  const params = new URLSearchParams({
    organizerId: youngOrganizationFilter(sourceId),
  });
  return `/catalog/young-events?${params}`;
}
