<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, tick } from "svelte";
import Panel from "#lib/components/Panel.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { NativeSelect } from "#lib/components/ui/native-select/index.js";
import { Switch } from "#lib/components/ui/switch/index.js";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  type ChannelPreference,
  type NotificationCategory,
  notificationCategories,
  notificationPreferenceSchema,
  type WeatherSettings,
  weatherReminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import { invalidateAll } from "$app/navigation";
import type { SettingsCopy } from "./settings-component-types";

interface Props {
  channels: ChannelPreference[];
  weather: WeatherSettings;
  userId: string;
  copy: SettingsCopy["settings"]["preferences"]["notifications"];
  interactive: boolean;
}
let { channels, weather, copy, userId, interactive }: Props = $props();
let pending = $state.raw<ChannelPreference | null>(null);
let saved = $state.raw<ChannelPreference[]>([]);
let savingWeather = $state.raw<WeatherSettings | null>(null);
let savedWeather = $state.raw<WeatherSettings | null>(null);
const settings = $derived(
  savingWeather ??
    (savedWeather && savedWeather.version > weather.version
      ? savedWeather
      : weather),
);
const busy = $derived(!!(pending || savingWeather));
const campuses = $derived([
  { value: "ustc-main", label: copy.weather.main },
  { value: "ustc-gaoxin", label: copy.weather.gaoxin },
]);
let destroyed = false;
onDestroy(() => {
  destroyed = true;
});
const choices = $derived(
  channels.map((row) => {
    if (pending?.channel === row.channel) return pending;
    return (
      saved.find(
        (entry) => entry.channel === row.channel && entry.version > row.version,
      ) ?? row
    );
  }),
);

async function change(
  row: ChannelPreference,
  category: NotificationCategory,
  enabled: boolean,
) {
  if (!interactive || busy) return;
  const categories = notificationCategories.filter((item) =>
    item === category ? enabled : row.categories.includes(item),
  );
  pending = { ...row, categories };
  await save(
    "/api/workspace/notification-preferences",
    { channel: row.channel, categories, version: row.version },
    (result) => {
      const updated = notificationPreferenceSchema.parse(result);
      if (
        updated.channel !== row.channel ||
        updated.version !== row.version + 1
      )
        throw new Error("Unexpected preference response");
      saved = [
        ...saved.filter((entry) => entry.channel !== row.channel),
        updated,
      ];
      if (row.channel === "inbox") void invalidateAll();
    },
  );
}

function changeCampus(daily: boolean, campus: WeatherSettings["dailyCampus"]) {
  if (daily) void changeWeather({ dailyCampus: campus });
  else if (campus !== "both") void changeWeather({ rainCampus: campus });
}

async function changeWeather(patch: Partial<WeatherSettings>) {
  if (!interactive || busy) return;
  const next = weatherReminderSchema.parse({ ...settings, ...patch });
  if (!next.dailyEnabled) next.dailyQQ = false;
  if (!next.rainEnabled) next.rainQQ = false;
  savingWeather = next;
  await save("/api/workspace/weather-reminders", next, (result) => {
    const updated = weatherReminderSchema.parse(result);
    if (updated.version !== next.version + 1)
      throw new Error("Unexpected weather version");
    savedWeather = updated;
  });
}

async function save(
  path: string,
  input: unknown,
  accept: (result: unknown) => void,
) {
  const target = document.activeElement;
  try {
    const response = await fetch(path, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...viewerHeaders(userId) },
      body: JSON.stringify(input),
    });
    if (destroyed) return;
    if (response.status === 409) {
      await invalidateAll();
      if (!destroyed) toast.error(copy.changed);
      return;
    }
    if (!response.ok) throw new Error("Preference write failed");
    const result: unknown = await response.json();
    if (destroyed) return;
    accept(result);
    toast.success(copy.saved);
  } catch {
    if (!destroyed) toast.error(copy.failed);
  } finally {
    pending = null;
    savingWeather = null;
    await tick();
    if (
      !destroyed &&
      document.activeElement === document.body &&
      target instanceof HTMLElement &&
      target.isConnected
    )
      target.focus();
  }
}
</script>

<Panel class="mt-2 border-t pt-5">
  {#snippet header()}
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="scroll-mt-24 text-lg font-semibold" id="notifications">{copy.title}</h2>
      <Button size="sm" variant="outline" href="/workspace/reminders">{copy.manage}</Button>
    </div>
    <p class="text-pretty text-sm text-muted-foreground">{copy.explanation}</p>
  {/snippet}
  <table class="w-full table-fixed text-sm" aria-labelledby="notifications" aria-busy={busy}>
    <thead>
      <tr class="border-b text-muted-foreground">
        <td class="max-sm:w-2/5"></td>
        {#each choices as row (row.channel)}
          <th scope="col" class="pb-2 text-center font-medium [overflow-wrap:anywhere]">{copy.channels[row.channel]}</th>
        {/each}
      </tr>
    </thead>
    <tbody class="divide-y">
      {#each notificationCategories as category (category)}
        <tr>
          <th scope="row" class="py-2 pr-2 text-left font-medium [overflow-wrap:anywhere]">{copy.categories[category]}</th>
          {#each choices as row (row.channel)}
            <td class="h-12 text-center align-middle">
              <Switch
                class="align-middle after:-inset-x-1.5 after:-inset-y-3.5"
                aria-label={`${copy.channels[row.channel]} · ${copy.categories[category]}`}
                disabled={!interactive || busy}
                bind:checked={()=>row.categories.includes(category),(enabled)=>void change(row,category,enabled)}
              />
            </td>
          {/each}
        </tr>
      {/each}
      {#each (["daily", "rain"] as const) as kind (kind)}
        {@const isDaily = kind === "daily"}
        {@const enabled = isDaily ? settings.dailyEnabled : settings.rainEnabled}
        <tr>
          <th scope="row" class="py-2 pr-2 text-left font-medium [overflow-wrap:anywhere]">{copy.weather[kind]}</th>
          <td class="h-12 text-center align-middle">
            <Switch
              class="align-middle after:-inset-x-1.5 after:-inset-y-3.5"
              aria-label={`${copy.channels.inbox} · ${copy.weather[kind]}`}
              disabled={!interactive || busy}
              bind:checked={()=>enabled,(value)=>void changeWeather(isDaily?{dailyEnabled:value}:{rainEnabled:value})}
            />
          </td>
          <td class="h-12 text-center align-middle">
            <Switch
              class="align-middle after:-inset-x-1.5 after:-inset-y-3.5"
              aria-label={`${copy.channels.qq} · ${copy.weather[kind]}`}
              disabled={!interactive || busy || !enabled}
              bind:checked={()=>isDaily?settings.dailyQQ:settings.rainQQ,(value)=>void changeWeather(isDaily?{dailyQQ:value}:{rainQQ:value})}
            />
          </td>
          <td class="text-center text-muted-foreground">—</td>
        </tr>
        {#if enabled}
          <tr>
            <td colspan="4" class="pb-3 pt-2">
              <div class="grid min-w-0 grid-cols-1 items-end gap-3 min-[380px]:grid-cols-2">
                <label class="grid min-w-0 gap-1">
                  <span class="text-xs text-muted-foreground">{copy.weather.campus}</span>
                  <NativeSelect class="w-full" disabled={!interactive||busy}
                    aria-label={`${copy.weather[kind]} · ${copy.weather.campus}`}
                    options={isDaily?[{value:"both",label:copy.weather.both},...campuses]:campuses}
                    bind:value={()=>isDaily?settings.dailyCampus:settings.rainCampus,(value)=>changeCampus(isDaily,value)}
                  />
                </label>
                {#if isDaily}
                  <label class="grid min-w-0 gap-1">
                    <span class="text-xs text-muted-foreground">{copy.weather.time}</span>
                    <Input type="time" required value={settings.dailyTime} disabled={!interactive||busy}
                      onchange={(event)=>{
                        const target = event.currentTarget;
                        if (!target.validity.valid) target.value = settings.dailyTime;
                        else if (target.value !== settings.dailyTime) void changeWeather({dailyTime:target.value});
                      }}/>
                  </label>
                {/if}
              </div>
            </td>
          </tr>
        {/if}
      {/each}
    </tbody>
  </table>
  <div class="grid gap-1 text-pretty text-sm text-muted-foreground">
    <p>{copy.weather.explanation}</p>
    <p>{copy.qq}</p>
    <p>{copy.ios}</p>
  </div>
</Panel>
