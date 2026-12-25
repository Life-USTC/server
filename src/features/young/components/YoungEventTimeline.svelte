<script lang="ts">
import type { YoungWebEventDetail } from "@/features/young/server/young-event-service";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { toShanghaiDateTimeLocalValue } from "@/lib/time/shanghai-format";
import {
  youngEventTimeline,
  youngNowPosition,
} from "../lib/young-event-timeline";

interface Props {
  event: YoungWebEventDetail;
  now: number;
  copy: AppPageCopy["youngEvents"];
}

let { event, now, copy }: Props = $props();
const timeline = $derived(youngEventTimeline(event, copy));
const nextStep = $derived(timeline.steps.find((step) => step.at > now));
const currentTime = $derived(new Date(now));
const position = $derived(youngNowPosition(timeline, now));
</script>

{#if timeline.steps.length}
  <figure class="min-w-0 text-xs tabular-nums" aria-label={timeline.title}>
    <figcaption class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <span class="text-sm font-medium">{timeline.title}</span>
      <span class="text-muted-foreground">
        {timeline.year ? `${timeline.year} · ${copy.timeline.zone}` : copy.timeline.zone}
      </span>
    </figcaption>
    <div class="overflow-x-auto sm:text-sm">
      <div
        class="track"
        style:--count={timeline.count}
        style:--now={`${position * 100}%`}
      >
        <time
          class="now font-medium text-primary-text"
          datetime={currentTime.toISOString()}
          aria-current="time"
        >
          <span class="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap">{copy.timeline.now}</span>
          <span class="sr-only"> {toShanghaiDateTimeLocalValue(currentTime).replace("T", " ")}</span>
        </time>
        <ol class="grid text-center">
          {#each timeline.steps as step (step.at)}
            <li class={["min-w-0", step === nextStep && "rounded bg-accent text-primary-text"]} data-past={step.at <= now}>
              <div class="font-medium text-balance wrap-anywhere">
                {#each step.labels as label (label)}
                  <span class="block">{label}</span>
                {/each}
              </div>
              <time datetime={new Date(step.at).toISOString()} class="mt-1 block text-muted-foreground">
                {#if !timeline.year}<span class="block">{step.year}</span>{/if}
                {step.day} <span class="block">{step.time}</span>
              </time>
            </li>
          {/each}
          {#if timeline.undatedNotice}
            <li class="undated min-w-0" data-past={timeline.undatedNotice === "past"}>
              <div class="font-medium text-balance wrap-anywhere">{copy.timeline.notice}</div>
              <div class="mt-1 text-balance text-muted-foreground wrap-anywhere">{copy.timeline.undated}</div>
            </li>
          {/if}
        </ol>
      </div>
    </div>
  </figure>
{:else}
  <p class="text-sm text-muted-foreground">
    {timeline.undatedNotice === "current" ? copy.timeline.notice : copy.eventTime} · {copy.timeline.undated}
  </p>
{/if}

<style>
  .track {
    --inset: calc(50% / var(--count));
    --line: color-mix(in oklab, var(--muted-foreground) 80%, var(--background));
    --position: clamp(0.5rem, var(--now), 100% - 0.5rem);
    position: relative;
    margin: 2.25rem 0.5rem 0.25rem;
    min-width: calc(3.375rem * var(--count));
  }
  .track::before, .track::after {
    content: "";
    position: absolute;
    top: -1px;
    left: min(var(--inset), var(--position));
    right: min(var(--inset), 100% - var(--position));
    height: 2px;
    background: var(--line);
  }
  .track::after {
    right: calc(100% - var(--position));
    background: var(--primary-text);
  }
  ol {
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
  }
  li {
    position: relative;
    display: grid;
    grid-row: span 2;
    grid-template-rows: subgrid;
    padding: 0.75rem 0.12rem 0;
  }
  li::before {
    content: "";
    position: absolute;
    z-index: 1;
    left: 50%;
    top: 0;
    translate: -50% -50%;
    width: 0.55rem;
    height: 0.55rem;
    border: 2px solid var(--muted-foreground);
    border-radius: 50%;
    background: var(--background);
  }
  li[data-past="true"]::before {
    background: var(--primary-text);
    border-color: var(--primary-text);
  }
  .undated::after {
    content: "";
    position: absolute;
    inset: -1px 50% auto -50%;
    background: var(--background);
    border-top: 2px dashed var(--line);
  }
  .now {
    position: absolute;
    z-index: 2;
    top: 0;
    left: var(--position);
    translate: -50% -50%;
    width: 1rem;
    height: 1rem;
    border: 2px solid var(--background);
    border-radius: 50%;
    background: currentColor;
    box-shadow: 0 0 0 3px color-mix(in oklab, currentColor 20%, transparent);
  }
</style>
