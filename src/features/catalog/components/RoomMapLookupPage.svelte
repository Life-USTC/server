<script lang="ts">
import MapIcon from "@lucide/svelte/icons/map";
import XIcon from "@lucide/svelte/icons/x";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DirectoryTabs from "#lib/components/DirectoryTabs.svelte";
import { toolbarControlClass } from "#lib/components/toolbar-control.js";
import * as Accordion from "#lib/components/ui/accordion/index.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { modelIcons } from "#lib/model-icons.js";
import { CATALOG_SEARCH_MAX_LENGTH } from "@/features/catalog/lib/catalog-list-query";
import {
  CAMPUS_MAP_LINK,
  CLASSROOM_AVAILABILITY_LINK,
} from "@/features/catalog-links/lib/catalog-link-catalog-official-services";
import {
  catalogLinkVisitHref,
  localizeCatalogLink,
} from "@/features/catalog-links/lib/catalog-links";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import {
  ROOM_CODE_MAX_LENGTH,
  roomCodeFromLocation,
  roomHref,
} from "@/features/rooms/lib/room-code";
import {
  type RoomMapBuilding,
  type RoomMapCopy,
  type RoomMapMatch,
  type RoomMapResult,
  roomMatchDescription,
} from "@/features/rooms/lib/room-map-types";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { goto } from "$app/navigation";

let {
  copy,
  buildings = [],
  search,
  matches,
  initialRoom = "",
  initialMap,
  locale = DEFAULT_LOCALE,
}: {
  copy: RoomMapCopy & {
    filterLabel: string;
    noMatches: string;
    clearSearch: string;
  };
  search: string;
  matches: RoomMapMatch[];
  buildings?: RoomMapBuilding[];
  initialRoom?: string;
  initialMap: RoomMapResult | null;
  locale?: AppLocale;
} = $props();
const roomShortcuts = [CLASSROOM_AVAILABILITY_LINK, CAMPUS_MAP_LINK];
const rawRoom = $derived(initialRoom.trim());
const selectedRoom = $derived(initialMap?.code ?? "");
const invalid = $derived(Boolean(rawRoom && !initialMap));
const query = $derived(rawRoom || search);
const fieldName = $derived(rawRoom ? "room" : "search");
const fieldLabel = $derived(rawRoom ? copy.searchLabel : copy.filterLabel);
const campuses = $derived([
  ...new Set(
    buildings.map((building) => building.campus ?? copy.unknownCampus),
  ),
]);

const selection = $derived.by(() => {
  const building = buildings.find((entry) =>
    entry.floors.some((floor) => floor.codes.includes(selectedRoom)),
  );
  const floors = building?.floors
    .filter((floor) => floor.codes.includes(selectedRoom))
    .map((floor) => `${building.building}:${floor.floor}`);
  return { building, floors };
});

let openedCampus = $derived(
  selection.building ? [selection.building.campus ?? copy.unknownCampus] : [],
);
let openedBuilding = $derived(
  selection.building ? [selection.building.building] : [],
);
let openedFloor = $derived(selection.floors ?? []);

function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const value = String(fields.get(fieldName) ?? "").trim();
  if (value === query) {
    void goto(window.location.href, {
      invalidateAll: true,
      replaceState: true,
      reset: false,
    });
    return;
  }
  const code = roomCodeFromLocation(value);
  const exact =
    code &&
    buildings.some(({ floors }) =>
      floors.some(({ codes }) => codes.includes(code)),
    );
  const key = exact ? "room" : fieldName;
  void goto(
    value
      ? `/catalog/rooms?${new URLSearchParams({ [key]: value })}`
      : "/catalog/rooms",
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
  {#snippet before()}<DirectoryTabs />{/snippet}
  {#snippet actions()}
    {#each roomShortcuts as link (link.slug)}
      <Button
        href={catalogLinkVisitHref(link.slug)}
        size="sm"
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
      aria-label={fieldLabel}
      class="flex flex-wrap items-end gap-2"
      onsubmit={submit}
    >
      <Field.Field class="min-w-0 flex-1 basis-40">
        <Field.FieldLabel for="room-map-code">{fieldLabel}</Field.FieldLabel>
        {#key query}
          <Input
            id="room-map-code"
            name={fieldName}
            type="search"
            value={query}
            placeholder={copy.placeholder}
            maxlength={rawRoom ? ROOM_CODE_MAX_LENGTH : CATALOG_SEARCH_MAX_LENGTH}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "room-map-error" : undefined}
            autocomplete="off"
            spellcheck="false"
          />
        {/key}
      </Field.Field>
      <Button type="submit" class={toolbarControlClass} icon={MapIcon}>
        {copy.submit}
      </Button>
      {#if search}
        <Button
          href="/catalog/rooms" variant="ghost" icon={XIcon} size="icon"
          aria-label={copy.clearSearch} title={copy.clearSearch}
        />
      {/if}
    </form>
  {/snippet}

  {#if search}
    {#if matches.length}
      <section class="grid min-w-0 gap-3">
        <h2 class="section-heading">{roomCountLabel(matches.length)}</h2>
        <ul class="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {#each matches as room (room.code)}
            <li class="flex min-w-0 items-center gap-1">
              <a
                href={roomHref(room.code)}
                class="flex min-w-0 flex-1 items-center gap-3 rounded-md p-2 hover:bg-muted"
              >
                <modelIcons.room class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
                  <span class="font-medium">{room.code}</span>
                  <span class="text-sm text-muted-foreground">
                    {roomMatchDescription(room, copy.floorName)}
                  </span>
                </span>
              </a>
              <SaveButton type="room" id={room.code} name={room.code} compact />
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <CollectionEmpty title={copy.noMatches} variant="filter-clear">
        {#if roomCodeFromLocation(search)}
          <Button href={roomHref(search)} variant="outline" icon={MapIcon}>
            {copy.submit} {search}
          </Button>
        {/if}
      </CollectionEmpty>
    {/if}
  {:else if initialMap}
    {#key rawRoom}
      <RoomMapPreview
        {locale}
        code={rawRoom}
        {copy}
        {initialMap}
        className="w-full"
        inline
      />
    {/key}
  {:else if invalid}
    <Alert.Message id="room-map-error" variant="destructive">{copy.invalidCode}</Alert.Message>
  {:else if copy.sampleRooms.length}
    <CollectionEmpty class="py-0" title={copy.sampleGuidance} variant="setup">
      <div class="flex flex-wrap gap-2">
        {#each copy.sampleRooms as code (code)}
          <div class="inline-flex items-center gap-0.5">
            <Button
            href={roomHref(code)}
            variant="outline"
            size="sm"
            class="font-mono"
            icon={modelIcons.room}
          >
            {code}
          </Button>
            <SaveButton type="room" id={code} name={code} compact />
          </div>
        {/each}
      </div>
    </CollectionEmpty>
  {/if}

  {#if !search && buildings.length > 0}
    <section class="grid gap-3">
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
                  <Accordion.Item value={entry.building}>
                    <Accordion.Trigger level={4}>{entry.building} · {roomCountLabel(entry.roomCount)}</Accordion.Trigger>
                    <Accordion.Content>
                      <Accordion.Root multiple bind:value={openedFloor}>
                        {#each entry.floors as floor (floor.floor)}
                          <Accordion.Item value={`${entry.building}:${floor.floor}`}>
                            <Accordion.Trigger level={5}>{floorLabel(floor.floor)}</Accordion.Trigger>
                            <Accordion.Content>
                              <div class="flex flex-wrap gap-2">
                                {#if openedFloor.includes(`${entry.building}:${floor.floor}`)}
                                {#each floor.codes as code (code)}
                                  <div class="inline-flex items-center gap-0.5">
                                    <Button
                                    href={roomHref(code)}
                                    variant={code === selectedRoom ? "secondary" : "outline"}
                                    size="sm"
                                    aria-current={code === selectedRoom ? "location" : undefined}
                                    icon={modelIcons.room}
                                  >
                                    {code}
                                  </Button>
                                    <SaveButton type="room" id={code} name={code} compact />
                                  </div>
                                {/each}
                                {/if}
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
