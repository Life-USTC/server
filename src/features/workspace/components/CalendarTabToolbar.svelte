<script lang="ts">
import CalendarNavigation from "#lib/components/calendar/CalendarNavigation.svelte";
import MoreActionsMenu from "#lib/components/MoreActionsMenu.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import { addCampusMonths, formatCampusDate } from "@/lib/time/campus-date";
import PersonalCalendarLinkButton from "./PersonalCalendarLinkButton.svelte";

let {
  signedData,
  month,
  semester,
  today,
  selectDay,
}: {
  signedData: SignedWorkspaceData<"calendar">;
  month: string;
  semester?: string | null;
  today: string;
  selectDay: (date: string) => void;
} = $props();

const activitiesManageHref = "/catalog/young-events?list=tracked";
const copy = $derived(signedData.copy);
const canOpenFeed = $derived(
  signedData.calendarLinkState || signedData.calendarSubscriptionUrl,
);
const monthLabel = $derived(
  formatCampusDate(`${month}-01`, month, signedData.locale, {
    year: "numeric",
    month: "long",
  }),
);
let personalCalendarLink = $state<PersonalCalendarLinkButton>();
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2 sm:gap-2">
  <div class="flex min-w-0 flex-[1_0_min-content] flex-wrap items-baseline gap-x-2" aria-live="polite" aria-atomic="true">
    <h2 class="section-heading whitespace-nowrap @max-[12rem]/calendar:whitespace-normal">{monthLabel}</h2>
    {#if semester}<p class="record-meta text-balance break-words">{semester}</p>{/if}
  </div>
  <div class="flex items-center gap-2">
    <CalendarNavigation
      label={copy.workspace.calendarNavigationLabel}
      previousLabel={copy.sectionDetail.previousMonth}
      nextLabel={copy.sectionDetail.nextMonth}
      todayLabel={copy.workspace.todayAction}
      previous={() => selectDay(addCampusMonths(month, -1) + "-01")}
      next={() => selectDay(addCampusMonths(month, 1) + "-01")}
      reset={() => selectDay(today)}
    />
    <div class="calendar-controls xl:hidden">
      <MoreActionsMenu label={copy.workspace.calendarMoreActions} class="size-11 md:size-8">
        <DropdownMenu.Group>
          <DropdownMenu.Item>
            {#snippet render({ props })}
              <a {...props} href={activitiesManageHref}>{copy.youngEvents.workspace.manage}</a>
            {/snippet}
          </DropdownMenu.Item>
          {#if canOpenFeed}
            <DropdownMenu.Item onSelect={() => personalCalendarLink?.open()}>
              {copy.subscriptions.iCalLink}
            </DropdownMenu.Item>
          {/if}
        </DropdownMenu.Group>
      </MoreActionsMenu>
    </div>
  </div>
  <div class="hidden items-center gap-2 xl:flex">
    <Button href={activitiesManageHref} variant="outline">{copy.youngEvents.workspace.manage}</Button>
    {#if canOpenFeed}
      <PersonalCalendarLinkButton
        recoveryCopy={copy.subscriptions.calendarRecovery}
        bind:this={personalCalendarLink}
        buttonLabel={copy.subscriptions.iCalLink}
        failureMessage={copy.subscriptions.optOutRetry}
        sectionCopy={copy.sectionDetail}
        showSubscriptionsLink={true}
        subscriptionCalendarUrl={signedData.calendarSubscriptionUrl ?? ""}
        calendarLinkState={signedData.calendarLinkState}
      />
    {/if}
  </div>
</div>
