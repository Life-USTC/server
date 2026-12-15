<script lang="ts">
import Pin from "@lucide/svelte/icons/pin";
import { tick } from "svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import type { LinkPins } from "@/features/workspace/lib/link-pins.svelte";
import type {
  WorkspaceCopy,
  WorkspaceOverviewLinkItem,
} from "@/features/workspace/lib/workspace-controller-types";
import { page } from "$app/state";

let {
  link,
  pins,
  workspaceCopy,
}: {
  link: WorkspaceOverviewLinkItem;
  pins: LinkPins;
  workspaceCopy: {
    linkHub: Pick<WorkspaceCopy["linkHub"], "pin" | "unpin">;
  };
} = $props();
const action = $derived(link.isPinned ? "unpin" : "pin");

async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
  event.preventDefault();
  if (pins.pending || pins.stale) return;
  const { currentTarget, submitter } = event;
  const focused = submitter === document.activeElement;
  await pins.submit(link, new FormData(currentTarget));
  await tick();

  // A disabled submitter can hold focus until the next paint.
  if (!submitter?.isConnected) return;
  const active = document.activeElement;
  if (active !== document.body && active !== submitter) return;

  const row = currentTarget.closest("[data-catalog-link-slug]");
  const reload = row?.querySelector<HTMLButtonElement>('[role="alert"] button');
  if (focused) (reload ?? submitter).focus({ preventScroll: true });
  if (pins.failed === link.slug) {
    (reload ?? row)?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
  }
}
</script>

<form action="/api/workspace/link-pins" method="POST" onsubmit={submit}>
  <input name="slug" type="hidden" value={link.slug} />
  <input name="returnTo" type="hidden" value={page.url.pathname + page.url.search} />
  <input name="action" type="hidden" value={action} />
  <TableIconButton
    label={`${workspaceCopy.linkHub[action]} ${link.title}`}
    disabled={pins.pending !== null || pins.stale}
    loading={pins.pending === link.slug}
    type="submit"
    variant={link.isPinned ? "default" : "outline"}
    icon={Pin}
  />
</form>
