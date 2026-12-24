<script lang="ts">
import BusFrontIcon from "@lucide/svelte/icons/bus-front";
import { onMount } from "svelte";
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import BusDatePicker from "@/features/workspace/components/BusDatePicker.svelte";
import BusTab from "@/features/workspace/components/BusTab.svelte";
import { readCalendar } from "@/features/workspace/lib/bus";
import { readBusPreference } from "@/features/workspace/lib/bus-preferences.svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { isCampusDateKey } from "@/lib/time/campus-date";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const shell = getShellViewer();
const viewer = $derived(
  $shell.status === "ready" ? ($shell.viewer?.id ?? null) : undefined,
);
const busCopy = $derived(data.copy.bus);
let browserClock = $state.raw<Date>();
const now = $derived(
  browserClock ?? new Date(data.bus?.fetchedAt ?? Date.now()),
);
const today = $derived(shanghaiDayjs(now).format("YYYY-MM-DD"));
const url = $derived(page.shallow?.url ?? page.url);
const dateParam = $derived(url.searchParams.get("date"));
const serviceDate = $derived(isCampusDateKey(dateParam) ? dateParam : today);
let calendarAttempt = $state(0);
const calendar = latestRead(
  () =>
    data.bus?.service?.date === serviceDate
      ? null
      : { serviceDate, locale: data.locale, calendarAttempt },
  ({ serviceDate, locale }, signal) =>
    readCalendar(serviceDate, locale, signal),
);
const schedule = $derived(
  data.bus?.service?.date === serviceDate ? data.bus : calendar.value,
);

onMount(() => {
  browserClock = new Date();
  const timer = window.setInterval(() => {
    browserClock = new Date();
  }, 30_000);
  return () => window.clearInterval(timer);
});

function selectDate(date: string) {
  if (date === serviceDate || !isCampusDateKey(date)) return;
  const next = new URL(url.href);
  next.searchParams.set("date", date);
  next.searchParams.delete("trip");
  void goto(next, { shallow: true, state: page.state, reset: false });
}

let attempt = $state(0);
const preferences = latestRead(
  () => (viewer ? { viewer, attempt } : null),
  (request, signal) => readBusPreference(request.viewer, signal),
);
const failed = $derived(
  $shell.status === "error" || preferences.value === null,
);
const loading = $derived(
  viewer === undefined || (viewer && preferences.value === undefined),
);

function retryPreferences() {
  if ($shell.status === "error") void shell.retry();
  else attempt++;
}

// Keep edits made during the initial public load. Once a viewer is known,
// a change or loss of identity retires that planner and its pending saves.
let previousViewer: string | null | undefined;
let planner = $state(Symbol());
$effect.pre(() => {
  const current = viewer;
  if (previousViewer !== undefined && previousViewer !== current)
    planner = Symbol();
  previousViewer = current;
});
</script>

<svelte:head>
  <title>{data.copy.workspace.nav.bus.title} - Life@USTC</title>
</svelte:head>

<CollectionPage width="content">
  {#snippet header()}
    <header class="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h1 class="flex min-w-0 items-center gap-2 text-[1.375rem] font-semibold tracking-tight">
        <span class="hidden size-[2.125rem] shrink-0 place-items-center rounded-[0.7rem] bg-primary/10 text-primary-text min-[380px]:grid">
          <BusFrontIcon size={21} />
        </span>
        {data.copy.workspace.nav.bus.title}
      </h1>
      <BusDatePicker date={serviceDate} {today} {busCopy} onDate={selectDate} />
    </header>
  {/snippet}
  {#if preferences.value === "session-changed"}
    <Alert.Root variant="destructive" class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Alert.Description>{data.copy.bus.preferences.sessionChanged}</Alert.Description>
      <Button variant="outline" onclick={() => window.location.reload()}>{data.copy.bus.retry}</Button>
    </Alert.Root>
  {:else if failed}
    <Alert.Root variant="destructive" class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Alert.Description>{data.copy.bus.preferencesLoadFailed}</Alert.Description>
      <Button variant="outline" onclick={retryPreferences}>{data.copy.bus.retry}</Button>
    </Alert.Root>
  {:else if loading}
    <Skeleton class="h-9 w-32" />
  {/if}

  {#key planner}
    <BusTab
      {busCopy}
      {schedule}
      initialSchedule={data.bus}
      feederRoutes={data.feederRoutes}
      {serviceDate}
      {today}
      {now}
      translated={data.locale === "en-us"}
      onRetry={() => calendarAttempt++}
      thumbnails={data.shuttleThumbnails}
      savedPreference={preferences.value === "session-changed" ? undefined : preferences.value}
      {viewer}
    />
  {/key}
</CollectionPage>
