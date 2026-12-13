<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { formatMessage } from "@/shared/lib/format-message";
import type { AdminModerationDescription } from "./admin-moderation-description-types";
import type { AdminModerationCopy } from "./admin-moderation-page-types";

export let copy: AdminModerationCopy;
export let description: AdminModerationDescription;
export let descriptionTargetHref: (
  description: AdminModerationDescription,
) => string;
</script>

<Item.Root variant="muted">
  <Item.Content>
    <Item.Description>
      {formatMessage(copy.lastEditor, {
        name: description.lastEditedBy?.name ?? description.lastEditedBy?.username ?? copy.notAvailable,
      })}
    </Item.Description>
  </Item.Content>
  <Item.Actions class="flex-wrap">
    <Button href={descriptionTargetHref(description)} variant="outline">{copy.openTarget}</Button>
    {#if description.lastEditedBy?.id}
      <Button href={`/admin/users?search=${encodeURIComponent(description.lastEditedBy.id)}`} variant="outline">{copy.manageUser}</Button>
    {/if}
  </Item.Actions>
</Item.Root>
