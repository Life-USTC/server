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

export function canonicalYoungOrganizationSourceId(id: string): string | null {
  const sourceId = youngOrganizationSourceId(id);
  return sourceId && youngOrganizationFilter(sourceId) === id ? sourceId : null;
}

export function youngOrganizerHref(organizerId: string): string {
  return `/catalog/young-events/organizers/${encodeURIComponent(organizerId)}`;
}
