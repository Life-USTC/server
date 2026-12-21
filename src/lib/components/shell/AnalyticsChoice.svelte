<script lang="ts">
import { onMount } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import {
  analyticsPage,
  clearAnalyticsCookies,
  getWebAnalytics,
  startGoogleAnalytics,
} from "#lib/metrics/google-analytics.js";
import { trackingProtectionEnabled } from "#lib/metrics/web-visit.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { afterNavigate, beforeNavigate } from "$app/navigation";
import { page } from "$app/state";

let {
  measurementId,
  copy,
}: {
  measurementId: string;
  copy: LayoutCopy["analytics"];
} = $props();

const key = "life-ustc:google-analytics:v1";
// Keep earlier refusals and cross-tab withdrawal, but ask again before
// reporting search topics and public navigation under the expanded policy.
const grant = "allowed-v2";
type Choice = "allowed" | "declined";
let choice = $state<Choice | "ask" | "blocked" | "loading">("loading");
const privacy = $derived(page.route.id === "/privacy" && page.status === 200);
const view = $derived(
  choice === "loading"
    ? null
    : analyticsPage(
        page.route.id,
        page.status,
        new URL((page.shallow?.url ?? page.url).href),
      ),
);
const analytics = getWebAnalytics();
let departing: symbol | undefined;
beforeNavigate(() => {
  departing = analytics.tracker?.session;
});
afterNavigate((navigation) => {
  if (analytics.tracker && departing === analytics.tracker.session) {
    analytics.tracker.navigation(navigation);
  }
  departing = undefined;
});

function stop() {
  analytics.tracker?.stop();
  analytics.tracker = undefined;
}

function choose(value: Choice) {
  choice = value;
  try {
    localStorage.setItem(key, value === "allowed" ? grant : value);
  } catch {
    // Keep the decision for this tab when browser storage is unavailable.
  }
}

onMount(() => {
  function refresh() {
    if (trackingProtectionEnabled() || window[`ga-disable-${measurementId}`]) {
      choice = "blocked";
      return;
    }
    try {
      const stored = localStorage.getItem(key);
      choice =
        stored === grant
          ? "allowed"
          : stored === "declined"
            ? "declined"
            : "ask";
    } catch {
      if (choice === "loading") choice = "ask";
    }
  }
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) refresh();
  }
  refresh();
  window.addEventListener("storage", sync);
  window.addEventListener("pageshow", refresh);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener("pageshow", refresh);
    stop();
  };
});

$effect(() => {
  if (choice === "allowed" && view) {
    analytics.tracker ??= startGoogleAnalytics(measurementId);
    analytics.tracker.visit(view);
  } else {
    stop();
    if (choice === "declined" || choice === "blocked" || choice === "ask") {
      clearAnalyticsCookies(measurementId);
    }
  }
});
</script>

{#if (choice === "ask" && view) || (privacy && choice !== "loading")}
  <div class="shrink-0 px-4 pt-3 sm:px-5 lg:px-6">
    <section
      aria-label={copy.title}
      class="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border bg-card px-4 py-3 text-sm text-card-foreground"
      class:mx-auto={privacy}
      class:max-w-3xl={privacy}
    >
      <div class="min-w-0 flex-[1_1_22rem]">
        <p class="font-semibold">{copy.title}</p>
        <p class="mt-0.5 leading-relaxed text-muted-foreground" aria-live="polite">
          {#if choice === "ask"}
            {copy.prompt}
            {#if !privacy}
              <a class="whitespace-nowrap text-primary-text underline underline-offset-2" href="/privacy">{copy.policy}</a>
            {/if}
          {:else}
            {copy[choice]}
          {/if}
        </p>
      </div>
      {#if choice !== "blocked"}
        <div
          class="grid gap-2 max-sm:w-full [&_button]:border-muted-foreground [&_button]:px-2.5 md:[&_button]:min-h-9"
          class:grid-cols-2={choice === "ask"}
        >
          {#if choice === "ask"}
            <Button variant="outline" onclick={() => choose("declined")}>{copy.decline}</Button>
          {/if}
          {#if choice === "allowed"}
            <Button variant="outline" onclick={() => choose("declined")}>{copy.withdraw}</Button>
          {:else}
            <Button variant="outline" data-agent-confirm={copy.prompt} onclick={() => choose("allowed")}>{copy.allow}</Button>
          {/if}
        </div>
      {/if}
    </section>
  </div>
{/if}
