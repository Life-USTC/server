<script lang="ts">
import MapPinnedIcon from "@lucide/svelte/icons/map-pinned";
import { untrack } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import { toolbarControlClass } from "#lib/components/toolbar-control.js";
import * as Accordion from "#lib/components/ui/accordion/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import {
  CAMPUS_MAP_LINK,
  CLASSROOM_AVAILABILITY_LINK,
} from "@/features/catalog-links/lib/catalog-link-catalog-official-services";
import {
  catalogLinkVisitHref,
  localizeCatalogLink,
} from "@/features/catalog-links/lib/catalog-links";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type {
  RoomMapBuilding,
  RoomMapCopy,
} from "@/features/rooms/lib/room-map-types";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { goto } from "$app/navigation";

let {
  copy,
  buildings = [],
  initialRoom = "",

  locale = DEFAULT_LOCALE,
}: {
  copy: RoomMapCopy;
  buildings?: RoomMapBuilding[];
  initialRoom?: string;
  locale?: AppLocale;
} = $props();
const roomShortcuts = [CLASSROOM_AVAILABILITY_LINK, CAMPUS_MAP_LINK];
let input = $state(untrack(() => initialRoom));
let rawRoom = $derived(initialRoom.trim());
let selectedRoom = $derived(rawRoom.normalize("NFKC").toUpperCase());
let searchRevision = $state(0);
let openedCampus = $state<string[]>([]);
let openedBuilding = $state<string[]>([]);
let openedFloor = $state<string[]>([]);
let campuses = $derived([
  ...new Set(
    buildings.map((building) => building.campus ?? copy.unknownCampus),
  ),
]);

$effect(() => {
  input = rawRoom;
});
$effect(() => {
  const matching = buildings.find((building) =>
    building.floors.some((floor) => floor.codes.includes(selectedRoom)),
  );
  if (matching) {
    openedCampus = [matching.campus ?? copy.unknownCampus];
    openedBuilding = [matching.building];
    openedFloor = matching.floors
      .filter((floor) => floor.codes.includes(selectedRoom))
      .map((floor) => `${matching.building}:${floor.floor}`);
  } else {
    openedCampus = [];
    openedBuilding = [];
    openedFloor = [];
  }
});
function roomHref(code: string) {
  return `/catalog/rooms/${encodeURIComponent(code.trim())}`;
}
function submit(event: SubmitEvent) {
  event.preventDefault();
  const room = input.trim();
  if (room === rawRoom) {
    searchRevision += 1;
    void goto(window.location.href, { invalidateAll: true, reset: false });
    return;
  }
  void goto(
    room ? `/catalog/rooms?${new URLSearchParams({ room })}` : "/catalog/rooms",
    { reset: false },
  );
}

function roomCountLabel(roomCount: number) {
  return roomCount === 1
    ? copy.roomCountOne
    : copy.roomCount.replace("{count}", String(roomCount));
}

function floorLabel(floor: string) {
  return copy.floorName.replace("{floor}", floor);
}
</script>

<svelte:head>
  <title>{copy.title} - Life@USTC</title>
</svelte:head>

<CollectionPage description={copy.subtitle} title={copy.title}>
  {#snippet actions()}
    {#each roomShortcuts as link (link.slug)}
      <Button
        href={catalogLinkVisitHref(link.slug)}
        rel="noopener noreferrer"
        target="_blank"
        variant="outline"
      >
        {localizeCatalogLink(link, locale).title}
      </Button>
    {/each}
  {/snippet}
  {#snippet toolbar()}
    <form
      method="GET"
      action="/catalog/rooms"
      aria-label={copy.searchLabel}
      class="flex items-end gap-2"
      onsubmit={submit}
    >
      <Field.Field class="min-w-0 flex-1">
        <Field.FieldLabel for="room-map-code">{copy.searchLabel}</Field.FieldLabel>
        <Input
          id="room-map-code"
          name="room"
          bind:value={input}
          placeholder={copy.placeholder}
          maxlength={64}
          autocomplete="off"
          spellcheck="false"
        />
      </Field.Field>
      <Button
        type="submit"
        class={toolbarControlClass}
        variant="default"
      >
        <MapPinnedIcon data-icon="inline-start" aria-hidden="true" />
        {copy.submit}
      </Button>
    </form>
  {/snippet}



  {#if selectedRoom}
    {#key rawRoom}
      <RoomMapPreview

        {locale}
        code={rawRoom}
        {copy}
        className="w-full"
        refreshRevision={searchRevision}
        loadOnMount={true}
        inline={true}
      />
    {/key}
  {:else}
    <CollectionEmpty
      description={copy.empty}
      title={copy.emptyTitle}
      variant="setup"
    >
      {#if copy.sampleRooms.length > 0}
        <div class="grid gap-2" >
          <p class="text-muted-foreground text-sm">{copy.sampleGuidance}</p>
          <div class="flex flex-wrap gap-2">
            {#each copy.sampleRooms as code (code)}
              <Button
                href={roomHref(code)}
                variant="outline"
                size="sm"
                class="font-mono"

              >
                <MapPinnedIcon aria-hidden="true" />{code}
              </Button>
            {/each}
          </div>
        </div>
      {/if}
    </CollectionEmpty>

  {/if}
  {#if buildings.length > 0}
    <section class="grid gap-3" >
      <div class="grid gap-1">
        <h2 class="section-heading">{copy.browseTitle}</h2>
        <p class="text-muted-foreground text-sm">{copy.browseGuidance}</p>
      </div>
      <Accordion.Root multiple bind:value={openedCampus}>
        {#each campuses as campus (campus)}
          <Accordion.Item value={campus}>
            <Accordion.Trigger>{campus}</Accordion.Trigger>
            <Accordion.Content>
              <Accordion.Root multiple bind:value={openedBuilding}>
                {#each buildings.filter((building) => (building.campus ?? copy.unknownCampus) === campus) as entry (entry.building)}
                  <Accordion.Item value={entry.building} >
                    <Accordion.Trigger level={4}>{entry.building} · {roomCountLabel(entry.roomCount)}</Accordion.Trigger>
                    <Accordion.Content>
                      <Accordion.Root multiple bind:value={openedFloor}>
                        {#each entry.floors as floor (floor.floor)}
                          <Accordion.Item value={`${entry.building}:${floor.floor}`}>
                            <Accordion.Trigger level={5}>{floorLabel(floor.floor)}</Accordion.Trigger>
                            <Accordion.Content>
                              <div class="flex flex-wrap gap-2">
                                {#each floor.codes as code (code)}
                                  <Button href={roomHref(code)} variant={code === selectedRoom ? "secondary" : "outline"} size="sm" aria-current={code === selectedRoom ? "location" : undefined} ><MapPinnedIcon aria-hidden="true" />{code}</Button>
                                {/each}
                              </div>
                            </Accordion.Content>
                          </Accordion.Item>
                        {/each}
                      </Accordion.Root>
                    </Accordion.Content>
                  </Accordion.Item>
                {/each}
              </Accordion.Root>
            </Accordion.Content>
          </Accordion.Item>
        {/each}
      </Accordion.Root>
    </section>
  {/if}
</CollectionPage>
