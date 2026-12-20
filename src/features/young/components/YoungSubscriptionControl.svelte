<script lang="ts">
import { ChevronDownIcon } from "@lucide/svelte";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, untrack } from "svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  youngEventSubscriptionStateSchema,
  youngOrganizerSubscriptionStateSchema,
} from "@/lib/api/schemas/young-workspace-schemas";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { goto, invalidateAll } from "$app/navigation";
import { page } from "$app/state";

let {
  id,
  kind = "events",
  copy,
  initialState,
  compact = false,
}: {
  id: string;
  kind?: "events" | "organizers";
  copy: AppPageCopy["youngEvents"]["workspace"];
  initialState?: {
    subscribed: boolean;
    remindSignup?: boolean;
    remindDeadline?: boolean;
    remindStart?: boolean;
  };
  compact?: boolean;
} = $props();
let subscribed = $state(untrack(() => initialState?.subscribed ?? false));
let loaded = $state(untrack(() => initialState != null));
let failed = $state(false);
let signedIn = $state(untrack(() => initialState != null));
let busy = $state(false);
let remindSignup = $state(untrack(() => initialState?.remindSignup ?? true));
let remindDeadline = $state(
  untrack(() => initialState?.remindDeadline ?? true),
);
let remindStart = $state(untrack(() => initialState?.remindStart ?? true));
let refresh = $state(0);
let appliedServerState = "";
const endpoint = $derived(
  `/api/workspace/young-${kind === "events" ? "event" : "organizer"}-subscriptions/${encodeURIComponent(id)}`,
);
const prefix = $props.id();
const shellViewer = getShellViewer();
const viewerId = $derived($shellViewer.viewer?.id ?? null);
const viewerStatus = $derived($shellViewer.status);
const waitingForOrganizerViewer = $derived(
  kind === "organizers" && signedIn && !viewerId,
);
let destroyed = false;
onDestroy(() => {
  destroyed = true;
});
const actionOwner = $derived(
  JSON.stringify([
    endpoint,
    viewerId,
    viewerStatus,
    false,
    undefined,
    undefined,
  ]),
);
$effect(() => {
  void actionOwner;
  busy = false;
});
const reminderSummary = $derived(
  [
    remindSignup && copy.signupShort,
    remindDeadline && copy.deadlineShort,
    remindStart && copy.startShort,
  ]
    .filter(Boolean)
    .join(" · ") || copy.noReminders,
);

$effect(() => {
  const url = endpoint;

  if (initialState) {
    const serverState = [
      id,
      initialState.subscribed,
      initialState.remindSignup,
      initialState.remindDeadline,
      initialState.remindStart,
    ].join(":");
    // A fresh object identity from the parent must not wipe an in-progress edit.
    if (serverState !== appliedServerState) {
      appliedServerState = serverState;
      subscribed = initialState.subscribed;
      remindSignup = initialState.remindSignup ?? true;
      remindDeadline = initialState.remindDeadline ?? true;
      remindStart = initialState.remindStart ?? true;
    }
    loaded = true;
    signedIn = true;
    failed = false;
    return;
  }
  void refresh;
  loaded = false;
  failed = false;
  subscribed = false;
  signedIn = false;
  if (viewerStatus === "loading") return;
  if (viewerStatus === "error") {
    loaded = true;
    failed = true;
    return;
  }
  if (!viewerId) {
    loaded = true;
    return;
  }
  const controller = new AbortController();
  void (async () => {
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: "no-store",
        credentials: "same-origin",
      });
      if (response.status === 401) {
        signedIn = false;
        loaded = true;
        return;
      }
      if (!response.ok) throw new Error(copy.failed);
      signedIn = true;
      if (kind === "events") {
        const state = youngEventSubscriptionStateSchema.parse(
          await response.json(),
        );
        subscribed = state.subscribed;
        remindSignup = state.remindSignup;
        remindDeadline = state.remindDeadline;
        remindStart = state.remindStart;
      } else {
        subscribed = youngOrganizerSubscriptionStateSchema.parse(
          await response.json(),
        ).subscribed;
      }
    } catch {
      if (!controller.signal.aborted) failed = true;
    } finally {
      if (!controller.signal.aborted) loaded = true;
    }
  })();
  return () => controller.abort();
});

async function retry() {
  if (viewerStatus === "error") await shellViewer.retry();
  else refresh++;
}

async function save(next: boolean) {
  if (!signedIn) {
    await goto(
      `/account/sign-in?callbackUrl=${encodeURIComponent(page.url.pathname + page.url.search)}`,
    );

    return;
  }
  if (waitingForOrganizerViewer) return;
  const owner = actionOwner;
  const expectedViewer = kind === "organizers" ? viewerId : null;
  const current = () => !destroyed && owner === actionOwner;
  busy = true;
  try {
    const response = await fetch(endpoint, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(expectedViewer ? viewerHeaders(expectedViewer) : {}),
      },
      body: JSON.stringify({
        subscribed: next,
        ...(kind === "events"
          ? { remindSignup, remindDeadline, remindStart }
          : {}),
      }),
    });
    if (!response.ok) throw new Error(copy.failed);
    const body = await response.json();
    if (kind === "organizers") {
      const saved = youngOrganizerSubscriptionStateSchema.parse(body);
      if (saved.organizerId !== id || saved.subscribed !== next)
        throw new Error(copy.failed);
    }
    if (!current()) return;
    subscribed = next;
    toast.success(copy.saved);
    await invalidateAll();
  } catch {
    if (current()) toast.error(copy.failed);
  } finally {
    if (current()) busy = false;
  }
}
</script>

{#if compact}
  {#if failed}
    <span class="sr-only" role="alert">{copy.failed}</span>
    <Button variant="outline" onclick={retry}>{copy.retry}</Button>
  {:else}
    <Button
      class="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere] disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      disabled={!loaded || busy || waitingForOrganizerViewer}
      variant="outline"
      onclick={() => save(!subscribed)}
    >
      {!loaded ? copy.loading : kind === "organizers" ? (subscribed ? copy.unfollow : copy.follow) : (subscribed ? copy.unsubscribe : copy.subscribe)}
    </Button>
  {/if}
{:else}
  <div class="grid min-w-0 grid-cols-1 gap-3 [overflow-wrap:anywhere] [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal">
    <div class="flex flex-wrap items-center gap-3">
      {#if failed}
        <span role="alert">{copy.failed}</span>
        <Button size="sm" variant="outline" onclick={retry}>{copy.retry}</Button>
      {:else}
        <Button
          disabled={!loaded || busy || waitingForOrganizerViewer}
          variant="outline"
          onclick={() => save(!subscribed)}
        >
          {!loaded
            ? copy.loading
            : !signedIn
              ? copy.signin
              : kind === "events"
                ? subscribed ? copy.unsubscribe : copy.subscribe
                : subscribed ? copy.unfollow : copy.follow}
        </Button>
      {/if}
    {#if subscribed && loaded && !failed}<Badge variant="secondary">{kind === "events" ? copy.subscribed : copy.followed}</Badge>{/if}
    </div>
    {#if kind === "events" && subscribed && loaded && !failed}
      <div class="text-muted-foreground text-sm">{copy.reminderSummary.replace("{value}", reminderSummary)}</div>
      <Collapsible class="group/reminders">
        <CollapsibleTrigger>
          {#snippet render({ props })}
            <Button {...props} variant="ghost" size="sm">
              {copy.reminderSettings}
            <ChevronDownIcon data-icon="inline-end" class="transition-transform group-data-open/reminders:rotate-180" />
            </Button>
          {/snippet}
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div class="grid min-w-0 grid-cols-1 gap-3 pt-3">
            <Field.FieldSet disabled={busy}>
              <Field.FieldLegend class="sr-only">{copy.reminderSettings}</Field.FieldLegend>
              <Field.FieldGroup>
              <Field.Field orientation="horizontal"><Checkbox id={`${prefix}-signup`} bind:checked={remindSignup} /><Field.FieldLabel for={`${prefix}-signup`}>{copy.signupReminder}</Field.FieldLabel></Field.Field>
              <Field.Field orientation="horizontal"><Checkbox id={`${prefix}-deadline`} bind:checked={remindDeadline} /><Field.FieldLabel for={`${prefix}-deadline`}>{copy.deadlineReminder}</Field.FieldLabel></Field.Field>
              <Field.Field orientation="horizontal"><Checkbox id={`${prefix}-start`} bind:checked={remindStart} /><Field.FieldLabel for={`${prefix}-start`}>{copy.startReminder}</Field.FieldLabel></Field.Field>
              </Field.FieldGroup>
            </Field.FieldSet>
          <Button class="justify-self-start" disabled={busy} variant="outline" onclick={() => save(true)}>{copy.save}</Button>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    {/if}
  </div>
{/if}
