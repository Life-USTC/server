<script lang="ts">
import CalendarNavigation from "#lib/components/calendar/CalendarNavigation.svelte";
import MoreActionsMenu from "#lib/components/MoreActionsMenu.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import PersonalCalendarLinkButton from "./PersonalCalendarLinkButton.svelte";
import type { WorkspaceCalendarTabProps } from "./workspace-calendar-component-types";
export let workspaceCopy: WorkspaceCalendarTabProps["workspaceCopy"];
export let sectionCopy: WorkspaceCalendarTabProps["sectionCopy"];
export let subscriptionsCopy: WorkspaceCalendarTabProps["subscriptionsCopy"];
export let calendarLinkState: WorkspaceCalendarTabProps["calendarLinkState"];
export let calendarSubscriptionUrl: WorkspaceCalendarTabProps["calendarSubscriptionUrl"];
export let activitiesManageLabel: string;
export let monthLabel: string;
export let previous: () => void;
export let next: () => void;
export let reset: () => void;
const activitiesManageHref = "/workspace/subscriptions/activities";

let personalCalendarLink: PersonalCalendarLinkButton | undefined;
</script>

<div class="flex flex-wrap items-center gap-2" >
  <h2 class="calendar-heading mr-auto">{monthLabel}</h2>
  <CalendarNavigation label={workspaceCopy.calendarNavigationLabel} previousLabel={sectionCopy.previousMonth} nextLabel={sectionCopy.nextMonth} todayLabel={workspaceCopy.todayAction} {previous} {next} {reset} />
      <div class="xl:hidden">
      <MoreActionsMenu label={workspaceCopy.calendarMoreActions}>
        <DropdownMenu.Group>
          <DropdownMenu.Item>
            {#snippet render({ props })}
              <a {...props} href={activitiesManageHref}>{activitiesManageLabel}</a>
            {/snippet}
          </DropdownMenu.Item>
          {#if calendarLinkState || calendarSubscriptionUrl}
            <DropdownMenu.Item onSelect={() => personalCalendarLink?.open()}>
              {subscriptionsCopy.iCalLink}
            </DropdownMenu.Item>
          {/if}
        </DropdownMenu.Group>
      </MoreActionsMenu>
      </div>
  <div class="hidden flex-wrap items-center gap-2 xl:flex xl:justify-end">
    <Button href={activitiesManageHref} variant="outline">
      {activitiesManageLabel}
    </Button>
    {#if calendarLinkState || calendarSubscriptionUrl}
      <PersonalCalendarLinkButton
        bind:this={personalCalendarLink}
        buttonLabel={subscriptionsCopy.iCalLink}
        failureMessage={subscriptionsCopy.optOutRetry}
        {sectionCopy}
        showSubscriptionsLink={true}
        subscriptionCalendarUrl={calendarSubscriptionUrl ?? ""}
        {calendarLinkState}
      />
    {/if}
  </div>
</div>
