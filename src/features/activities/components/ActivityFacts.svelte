<script lang="ts">
import ModelIcon from "#lib/components/ModelIcon.svelte";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import { youngSeriesWithoutSignupWindow } from "@/features/young/lib/young-event-category";
import {
  youngDateRange,
  youngEventCapacity,
  youngLegacyOrganizerLabel,
  youngTimestamp,
} from "@/features/young/lib/young-event-display";
import {
  youngOrganizationFilter,
  youngOrganizerHref,
} from "@/features/young/lib/young-organization-filter";
import type { ActivityDetailData } from "../lib/activity";
import { activityDetailPeriod } from "../lib/detail-period";

let { data }: { data: ActivityDetailData } = $props();

const activity = $derived(data.activity);
const event = $derived(data.event);
const copy = $derived(data.copy.youngEvents);
const labels = $derived(data.campusUpdates);
const locale = $derived(data.locale);
const perSession = $derived(!!event && youngSeriesWithoutSignupWindow(event));
const period = $derived(activityDetailPeriod(activity, copy, locale));
const capacity = $derived(
  !event
    ? null
    : event.capacity != null && event.appliedCount == null
      ? String(event.capacity)
      : youngEventCapacity(event, copy.unknownValue),
);
const organizations = $derived.by(() => {
  if (!event) return [];
  const units: { sourceId: string; name: string | null; roles: string[] }[] =
    [];
  function add(unit: { sourceId: string; name: string | null }, role: string) {
    const row = units.find(({ sourceId }) => sourceId === unit.sourceId);
    if (!row) {
      units.push({ ...unit, roles: [role] });
      return;
    }
    row.name ??= unit.name;
    if (!row.roles.includes(role)) row.roles.push(role);
  }
  if (event.departmentId)
    add(
      { sourceId: event.departmentId, name: event.department },
      copy.organizingUnits,
    );
  for (const unit of event.sponsors ?? []) add(unit, copy.sponsor);
  for (const unit of event.organizers ?? []) add(unit, copy.deliveryUnits);
  return units;
});
const legacyOrganizer = $derived(
  event ? youngLegacyOrganizerLabel(event) : null,
);
</script>

<dl data-activity-facts class="grid min-w-0 grid-cols-[fit-content(36%)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2.5 text-sm leading-relaxed empty:hidden [&>dt]:text-muted-foreground [&>dd]:wrap-anywhere">
  {#if period}
    <dt>{copy.eventTime}</dt>
    <dd class="tabular-nums">{period}</dd>
  {/if}
  {#if data.locations?.length}
    <dt>{copy.location}</dt>
    <dd class="grid gap-1">
      {#each data.locations as {label, links} (label)}
        <div>
          {#if links.length === 1}
            <PlaceLink target={links[0]} {label} />
          {:else}
            {label}
            {#if links.length}
              <div class="flex flex-wrap gap-x-3 gap-y-1">
                {#each links as target (target.href)}
                  <PlaceLink {target} />
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      {/each}
    </dd>
  {:else if activity.locations.length}
    <dt>{copy.location}</dt>
    <dd>{activity.locations.join(" · ")}</dd>
  {/if}
  {#if activity.audiences.length}
    <dt>{labels.audience}</dt>
    <dd>{activity.audiences.join(" · ")}</dd>
  {/if}
  {#if activity.windows.length}
    <dt>{labels.relatedAction}</dt>
    <dd class="grid gap-1">
      {#each activity.windows as window (window.title)}
        <span>
          <span>{window.title}</span>
          {#if window.startsAt || window.endsAt}
            <span class="record-meta tabular-nums">
              {activityDetailPeriod({ ...window }, copy, locale) ?? ""}
            </span>
          {/if}
        </span>
      {/each}
    </dd>
  {/if}

  {#if event}
    {#if event.department && !event.departmentId}
      <dt>{copy.organizingUnits}</dt>
      <dd>{event.department}</dd>
    {/if}
    {#each organizations as organization (organization.sourceId)}
      <dt>{organization.roles.join(" · ")}</dt>
      <dd>
        <a class="text-primary-text underline decoration-current/40 underline-offset-4 hover:decoration-current" href={youngOrganizerHref(youngOrganizationFilter(organization.sourceId))}>
          <ModelIcon model="organizer" />{organization.name ?? `${copy.organizationNamePending} (${organization.sourceId})`}
        </a>
      </dd>
    {/each}
    {#if !event.organizers?.length && legacyOrganizer && legacyOrganizer !== event.department}
      <dt>{copy.deliveryUnits}</dt>
      <dd>
        {#if event.organizerId}
          <a class="text-primary-text underline decoration-current/40 underline-offset-4 hover:decoration-current" href={youngOrganizerHref(event.organizerId)}>
            <ModelIcon model="organizer" />{legacyOrganizer}
          </a>
        {:else}
          {legacyOrganizer}
        {/if}
      </dd>
    {/if}
    {#if !perSession && event.requiresSignup === false}
      <dt>{copy.signupRequirement}</dt>
      <dd>{copy.signupNotRequired}</dd>
    {:else if !perSession && event.applyStartAt}
      <dt>{copy.signupWindow}</dt>
      <dd class="tabular-nums">{youngDateRange(event.applyStartAt, event.applyEndAt, copy, locale)}</dd>
    {:else if !perSession && event.applyEndAt}
      <dt>{copy.signupDeadline}</dt>
      <dd class="tabular-nums">{youngTimestamp(event.applyEndAt, locale)}</dd>
    {:else if !perSession && event.requiresSignup === true}
      <dt>{copy.signupRequirement}</dt>
      <dd>{copy.signupRequired}</dd>
    {/if}
    {#if capacity !== null}
      <dt>{event.capacity == null ? copy.appliedCount : copy.capacity}</dt>
      <dd class="tabular-nums">{capacity}</dd>
    {/if}
    {#if event.hours != null}
      <dt>{copy.hours}</dt>
      <dd class="tabular-nums">{event.hours}</dd>
    {/if}
  {:else if activity.organizer}
    <dt>{copy.organizer}</dt>
    <dd>{activity.organizer}</dd>
  {/if}
</dl>
