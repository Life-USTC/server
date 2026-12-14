<script lang="ts">
import SearchIcon from "@lucide/svelte/icons/search";
import * as Field from "#lib/components/ui/field/index.js";
import * as InputGroup from "#lib/components/ui/input-group/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import type { GlobalSearch } from "@/features/search/lib/global-search.svelte";
import { GLOBAL_SEARCH_MAX_QUERY_LENGTH } from "@/features/search/lib/global-search-client";

let {
  search,
  copy,
}: {
  search: GlobalSearch;
  copy: LayoutCopy["globalSearch"];
} = $props();

const id = $derived(
  search.dialog ? "global-search-dialog-input" : "global-search-page-input",
);
const placeholder = $derived(
  search.dialog
    ? copy.title
    : search.signedIn
      ? copy.placeholderSignedIn
      : copy.placeholder,
);
</script>

<Field.Field class="@container/search-field min-w-0 flex-1 gap-1">
  <Field.Label class="sr-only" for={id}>
    {search.dialog ? copy.title : copy.pageTitle}
  </Field.Label>
  <InputGroup.Root class="min-w-0">
    <InputGroup.Addon class="@max-[10rem]/search-field:hidden">
      <SearchIcon aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />
    </InputGroup.Addon>
    <InputGroup.Input
      {id}
      bind:ref={search.input.element}
      value={search.input.text}
      aria-activedescendant={search.active ? search.itemId(search.active) : undefined}
      aria-autocomplete="list"
      aria-busy={search.phase === "searching"}
      aria-controls={search.phase === "ready" ? `${search.scopeId}-listbox` : undefined}
      aria-expanded={search.phase === "ready"}
      autocomplete="off"
      oncompositionend={(event) => search.update(event.currentTarget.value, "input")}
      oninput={(event) => search.update(event.currentTarget.value,
        event instanceof InputEvent && event.isComposing ? "composition" : "input")}
      onfocus={() => search.select()}
      onkeydown={(event) => search.keydown(event)}
      aria-describedby={search.signedIn && search.phase === "initial" ? `${search.scopeId}-personal-scope` : undefined}
      {placeholder}
      maxlength={GLOBAL_SEARCH_MAX_QUERY_LENGTH}
      role="combobox"
      type={search.dialog ? "text" : "search"}
    />
  </InputGroup.Root>
</Field.Field>
