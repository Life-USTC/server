<script lang="ts">
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "#lib/time/shanghai-format.js";
import type {
  WeatherCopy,
  WeatherPageHour,
} from "@/features/weather/server/weather-page-load";
import { buildHourlyChartGeometry } from "@/features/weather/weather-ui";
import { formatMessage } from "@/shared/lib/format-message";
import WeatherConditionIcon from "./WeatherConditionIcon.svelte";

let {
  hours,
  copy,
  labelledBy,
}: { hours: WeatherPageHour[]; copy: WeatherCopy; labelledBy: string } =
  $props();
const id = $props.id();
let width = $state(560);
let activeIndex = $state<number | null>(null);
const chart = $derived(buildHourlyChartGeometry(hours, width));
const hasRain = $derived(
  hours.some((hour) => hour.precipitationProbability != null),
);
const single = $derived(hours.length === 1);
const hour = $derived(
  single ? hours[0] : activeIndex === null ? null : hours[activeIndex],
);
const point = $derived(activeIndex === null ? null : chart.points[activeIndex]);

function rain(hour: WeatherPageHour) {
  const chance = hour.precipitationProbability;
  const amount = hour.precipitationAmount;
  return [
    chance == null
      ? ""
      : formatMessage(copy.precipitationProbability, { value: String(chance) }),
    amount != null && (amount > 0 || chance == null) ? `${amount} mm` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function time(hour: WeatherPageHour) {
  const date = new Date(hour.at);
  return `${formatShanghaiDate(date)} ${formatShanghaiTime(date)}`;
}

function describe(hour: WeatherPageHour) {
  return [
    time(hour),
    `${Math.round(hour.temperature)}°C`,
    hour.condition?.text,
    rain(hour),
  ]
    .filter(Boolean)
    .join(" · ");
}

function inspectPointer(event: PointerEvent) {
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (!bounds.width) return;
  const x = ((event.clientX - bounds.left) * width) / bounds.width;
  let nearest = 0;
  chart.points.forEach((point, index) => {
    if (Math.abs(point.x - x) < Math.abs(chart.points[nearest].x - x))
      nearest = index;
  });
  activeIndex = nearest;
}

function inspectKeyboard(event: KeyboardEvent) {
  const current = activeIndex ?? 0;
  switch (event.key) {
    case "ArrowRight":
    case "ArrowUp":
      activeIndex = Math.min(hours.length - 1, current + 1);
      break;
    case "ArrowLeft":
    case "ArrowDown":
      activeIndex = Math.max(0, current - 1);
      break;
    case "Home":
      activeIndex = 0;
      break;
    case "End":
      activeIndex = hours.length - 1;
      break;
    case "Escape":
      activeIndex = null;
      break;
    default:
      return;
  }
  event.preventDefault();
}
</script>

<section class="grid min-w-0 gap-1">
  <h3 id="{id}-title" class="text-sm font-medium">{copy.hourlyForecast}</h3>

  <div class="grid min-h-[2.125rem] min-w-0 items-center text-xs">
    {#if hour}
      <div role={single ? undefined : "tooltip"} class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <time datetime={hour.at}>{time(hour)}</time>
        <span class="inline-flex min-w-0 items-center gap-1 font-medium wrap-anywhere">
          {#if hour.condition}<WeatherConditionIcon icon={hour.condition.icon} class="size-4" />{hour.condition.text}{/if}
          {Math.round(hour.temperature)}°C
        </span>
        {#if rain(hour)}<span class="text-muted-foreground">{rain(hour)}</span>{/if}
      </div>
    {:else}
      <div class="text-muted-foreground flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5" aria-hidden="true">
        <span class="flex items-center gap-1.5">
          <span class="h-0.5 w-3 bg-[var(--weather-temp)]"></span>{copy.temperatureLegend}
        </span>
        {#if hasRain}
          <span class="flex items-center gap-1.5">
            <span class="h-2 w-2 bg-[var(--weather-precip)]/70"></span>{copy.precipitationLegend}
          </span>
        {/if}
      </div>
    {/if}
  </div>

  {#if !single}
    <span class="sr-only" id="{id}-hint">{copy.hourlyChartHint}</span>
    <div
      class="min-w-0 cursor-crosshair touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      bind:clientWidth={width}
      role="slider"
      tabindex="0"
      aria-labelledby="{labelledBy} {id}-title"
      aria-describedby="{id}-hint"
      aria-valuemin="0"
      aria-valuemax={hours.length - 1}
      aria-valuenow={activeIndex ?? 0}
      aria-valuetext={describe(hour ?? hours[0])}
      onpointermove={inspectPointer}
      onpointerdown={inspectPointer}
      onpointerleave={(event) => { if (event.pointerType === "mouse") activeIndex = null; }}
      onfocus={() => { activeIndex ??= 0; }}
      onblur={() => { activeIndex = null; }}
      onkeydown={inspectKeyboard}
    >
      <svg viewBox="0 0 {width} {chart.height}" height={chart.height} class="block w-full select-none" aria-hidden="true">
        <line x1="0" x2={width} y1={chart.baseline} y2={chart.baseline} class="stroke-border" stroke-dasharray="3 4" />
        {#if chart.area}<path d={chart.area} class="fill-[var(--weather-temp)]/10" />{/if}
        {#each chart.bars as bar (bar)}
          <rect x={bar.x} y={bar.y} width={bar.width} height={bar.height} rx="2" class="fill-[var(--weather-precip)]/60" />
        {/each}
        {#if chart.line}
          <path d={chart.line} fill="none" class="stroke-[var(--weather-temp)]" stroke-width="2" vector-effect="non-scaling-stroke" />
        {/if}
        {#each chart.isolated as dot (dot)}
          <circle cx={dot.x} cy={dot.y} r="3" class="fill-[var(--weather-temp)]" />
        {/each}
        {#each chart.labels as label (label)}
          <text x={label.x} y={chart.height - 6} text-anchor={label.anchor} class="fill-muted-foreground text-[11px]">{label.text}</text>
        {/each}
        {#if point}
          <line x1={point.x} x2={point.x} y1="3" y2={chart.baseline} class="stroke-foreground/30" />
          <circle cx={point.x} cy={point.y} r="4" class="fill-[var(--weather-temp)] stroke-background stroke-2" />
        {/if}
        {#each chart.temperatures as temp (temp)}
          <text
            x={temp.x} y={temp.y} text-anchor="middle"
            class="fill-foreground stroke-background stroke-[3] text-xs font-medium [paint-order:stroke]"
          >{temp.text}</text>
        {/each}
      </svg>
    </div>
  {/if}
</section>
