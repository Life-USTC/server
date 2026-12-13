<script lang="ts">
import Droplets from "@lucide/svelte/icons/droplets";
import Thermometer from "@lucide/svelte/icons/thermometer";
import Wind from "@lucide/svelte/icons/wind";
import Panel from "#lib/components/Panel.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import type {
  WeatherCopy,
  WeatherPageLocation,
} from "@/features/weather/server/weather-page-load";
import { temperatureRangePositions } from "@/features/weather/weather-ui";
import { formatMessage } from "@/shared/lib/format-message";
import WeatherConditionIcon from "./WeatherConditionIcon.svelte";
import WeatherHourlyChart from "./WeatherHourlyChart.svelte";

let { location, copy }: { location: WeatherPageLocation; copy: WeatherCopy } =
  $props();
const { locationKey, snapshot } = $derived(location);
const heading = $props.id();

function temperature(value: number | null) {
  return value === null ? "—" : `${Math.round(value)}°`;
}
</script>

<Panel class="gap-3 max-md:gap-0">
  {#snippet header()}
    <h2 id={heading} class="section-heading max-md:sr-only" data-weather-location={locationKey}>
      {copy.locationNames[locationKey]}
    </h2>
  {/snippet}

  {#if !snapshot}
    <p class="text-muted-foreground text-sm">{copy.unavailable}</p>
  {:else}
    {@const { current, hourly, daily, alerts } = snapshot}
    <div class="grid min-w-0 gap-5 tabular-nums" data-weather-location={locationKey}>
      {#each alerts as alert (alert)}
        <Alert.Root aria-label={copy.alerts}>
          <Alert.Title class="wrap-anywhere">{alert.title}{alert.level ? ` (${alert.level})` : ""}</Alert.Title>
          {#if alert.content}<Alert.Description class="wrap-anywhere">{alert.content}</Alert.Description>{/if}
        </Alert.Root>
      {/each}

      <section class="grid content-start gap-3 md:min-h-20" aria-label={copy.currentConditions}>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div class="flex items-center gap-2">
            {#if current.temperature != null && current.condition}
              <WeatherConditionIcon icon={current.condition.icon} class="size-12" />
            {/if}
            <span class="text-5xl font-light tracking-tight">{temperature(current.temperature)}</span>
          </div>
          <div class="grid min-w-0 gap-0.5">
            <span class="font-medium">{current.temperature === null ? copy.noReading : current.condition?.text}</span>
            {#if current.range}<span class="text-muted-foreground text-sm">{current.range}</span>{/if}
          </div>
        </div>

        {#if current.humidity != null || current.wind || current.feelsLike != null || current.observation}
          <div class="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {#if current.feelsLike != null}
              <span class="inline-flex items-center gap-1">
                <Thermometer class="size-4" aria-hidden="true" />
                {formatMessage(copy.feelsLike, { value: String(Math.round(current.feelsLike)) })}
              </span>
            {/if}
            {#if current.humidity != null}
              <span class="inline-flex items-center gap-1">
                <Droplets class="size-4" aria-hidden="true" />
                {formatMessage(copy.humidity, { value: String(current.humidity) })}
              </span>
            {/if}
            {#if current.wind}
              <span class="inline-flex items-center gap-1">
                <Wind class="size-4" aria-hidden="true" />
                {current.wind}
              </span>
            {/if}
            {#if current.observation}
              <span class="text-xs">{current.observation}</span>
            {/if}
          </div>
        {/if}
      </section>

      {#if hourly.length}
        <WeatherHourlyChart hours={hourly} {copy} labelledBy={heading} />
      {/if}

      {#if daily.length}
        {@const ranges = temperatureRangePositions(daily)}
        <section class="grid gap-2">
          <h3 class="text-sm font-medium">{copy.dailyForecast}</h3>
          <ul class="grid gap-2">
            {#each daily as day, i (day.date)}
              <li class="flex items-center gap-1.5 text-sm sm:gap-2">
                <time class="w-11 shrink-0" datetime={day.date} title={day.date}>{day.label}</time>
                <span class="text-muted-foreground flex min-w-0 flex-[1.6] max-w-40 items-center gap-1.5">
                  {#if day.condition}
                    <WeatherConditionIcon icon={day.condition.icon} class="size-4 shrink-0" />
                    <span class="wrap-anywhere">{day.condition.text}</span>
                  {/if}
                </span>
                <span class="text-muted-foreground w-8 text-right">
                  <span class="sr-only">{copy.low} </span>{temperature(day.temperatureLow)}
                </span>
                <span class="bg-muted relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full" aria-hidden="true">
                  <span class="absolute inset-y-0 min-w-1 rounded-full bg-gradient-to-r from-[var(--weather-temp-low)] to-[var(--weather-temp-high)]"
                    style:left="min({ranges[i].left}%, calc(100% - 0.25rem))" style:width="{ranges[i].width}%"></span>
                </span>
                <span class="w-8 text-right font-medium">
                  <span class="sr-only">{copy.high} </span>{temperature(day.temperatureHigh)}
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <div class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs">
        <span>{snapshot.updatedAt}</span>
        {#if snapshot.providers.length}
          <span><span class="sr-only">{copy.dataProviders} </span>{snapshot.providers.join(" · ")}</span>
        {/if}
        {#if !alerts.length}<span class="ms-auto">{copy.noAlerts}</span>{/if}
      </div>
    </div>
  {/if}
</Panel>
