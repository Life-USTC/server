<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, tick } from "svelte";
import Panel from "#lib/components/Panel.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Switch } from "#lib/components/ui/switch/index.js";
import { WORKSPACE_NOTIFICATIONS_PATH } from "@/features/workspace/lib/workspace-nav";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  type ChannelPreference,
  type NotificationCategory,
  notificationCategories,
  notificationPreferenceSchema,
} from "@/lib/api/schemas/workspace-reminders";
import { invalidateAll } from "$app/navigation";
import type { SettingsCopy } from "./settings-component-types";

interface Props {
  channels: ChannelPreference[];
  userId: string;
  copy: SettingsCopy["settings"]["preferences"]["notifications"];
  interactive: boolean;
}
let { channels, copy, userId, interactive }: Props = $props();
let pending = $state.raw<ChannelPreference | null>(null);
let saved = $state.raw<ChannelPreference[]>([]);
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
  if (!interactive || pending) return;
  const categories = notificationCategories.filter((item) =>
    item === category ? enabled : row.categories.includes(item),
  );
  const target = document.activeElement;
  pending = { ...row, categories };
  try {
    const response = await fetch("/api/workspace/notification-preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...viewerHeaders(userId) },
      body: JSON.stringify({
        channel: row.channel,
        categories,
        version: row.version,
      }),
    });
    if (destroyed) return;
    if (response.status === 409) {
      await invalidateAll();
      if (!destroyed) toast.error(copy.changed);
      return;
    }
    if (!response.ok) throw new Error("Preference write failed");
    const updated = notificationPreferenceSchema.parse(await response.json());
    if (destroyed) return;
    if (updated.channel !== row.channel || updated.version !== row.version + 1)
      throw new Error("Unexpected preference response");
    saved = [
      ...saved.filter((entry) => entry.channel !== row.channel),
      updated,
    ];
    toast.success(copy.saved);
    if (row.channel === "inbox") void invalidateAll();
  } catch {
    if (!destroyed) toast.error(copy.failed);
  } finally {
    pending = null;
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
      <Button size="sm" variant="outline" href={`${WORKSPACE_NOTIFICATIONS_PATH}?view=recurring`}>{copy.manage}</Button>
    </div>
    <p class="text-pretty text-sm text-muted-foreground">{copy.explanation}</p>
  {/snippet}
  <table class="w-full table-fixed text-sm" aria-labelledby="notifications" aria-busy={pending!==null}>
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
                disabled={!interactive || pending!==null}
                bind:checked={()=>row.categories.includes(category),(enabled)=>void change(row,category,enabled)}
              />
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="grid gap-1 text-pretty text-sm text-muted-foreground">
    <p>{copy.qq}</p>
    <p>{copy.ios}</p>
  </div>
</Panel>
