<script lang="ts">
import XIcon from "@lucide/svelte/icons/x";
import SearchField from "#lib/components/SearchField.svelte";
import { toolbarControlClass } from "#lib/components/toolbar-control.js";
import { Button } from "#lib/components/ui/button/index.js";
import type { AdminUsersCommonCopy, AdminUsersCopy } from "./admin-user-types";

export let commonCopy: AdminUsersCommonCopy;
export let copy: AdminUsersCopy;
export let values: Record<string, string>;
export let onchange: (patch: Record<string, string>) => void;
export let id: string;
</script>

    <div class="flex min-w-0 basis-full flex-wrap items-center gap-2">
      <SearchField {id} form="admin-users-filters" label={commonCopy.search} placeholder={copy.searchPlaceholder} value={values.search ?? ""} oninput={(event) => onchange({ search: event.currentTarget.value })} />
      {#if Object.values(values).some(Boolean)}
        <Button icon={XIcon} href="/admin/users" variant="outline" class={toolbarControlClass}>
          {commonCopy.clear}
        </Button>
      {/if}
    </div>
