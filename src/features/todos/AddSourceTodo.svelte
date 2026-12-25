<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { toShanghaiDateTimeLocalValue } from "@/lib/time/shanghai-format";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { sourceTimes } from "./lib/source";
import { TODO_TITLE_MAX_LENGTH } from "./lib/todo-limits";

let {
  label,
  title,
  at,
  body,
  anchor = "",
}: {
  label: string;
  title: string;
  at?: string;
  body?: HTMLElement;
  anchor?: string;
} = $props();
const viewer = getShellViewer();
function open() {
  const owner = $viewer.viewer?.id;
  if (!owner) return;
  const times = at
    ? [toShanghaiDateTimeLocalValue(at)]
    : sourceTimes(body?.innerText ?? "");
  const todoSource = {
    owner,
    title: title.slice(0, TODO_TITLE_MAX_LENGTH),
    href: page.url.origin + page.url.pathname + anchor,
    times,
  };
  void goto("/workspace/todos", { state: { todoSource } });
}
</script>

{#if $viewer.status === "ready" && $viewer.viewer}
  <Button variant="outline" onclick={open}>{label}</Button>
{/if}
