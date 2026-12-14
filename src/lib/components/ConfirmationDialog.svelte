<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { type ComponentProps, onDestroy, type Snippet } from "svelte";
import {
  CONFIRMATION_TIMEOUT_MS,
  type ConfirmAction,
  type ConfirmationLabels,
  type ConfirmationResult,
  rejected,
  reloadPage,
  runConfirmation,
} from "#lib/browser/confirmation.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { enhance, type SubmitFunction } from "$app/forms";

type Props = ComponentProps<typeof AlertDialog.Heading> &
  Omit<
    ComponentProps<typeof AlertDialog.Actions>,
    "onclick" | "pending" | "busy" | "focusConfirm"
  > & {
    action: string | ConfirmAction;
    labels: ConfirmationLabels;
    close: () => void;
    children?: Snippet<[disabled: boolean]>;
  };

let {
  title,
  titleId,
  description,
  descriptionClass,
  labels,
  action,
  close,
  children,
  pendingLabel,
  cancelLabel,
  ...buttons
}: Props = $props();

let pending = $state(false);
let error = $state("");
let reload = $state(false);
let cancelRequest: (() => void) | undefined;
onDestroy(() => cancelRequest?.());

function begin() {
  if (pending || reload || buttons.confirmDisabled) return false;
  error = "";
  pending = true;
  return true;
}

function promptReload(message: string) {
  pending = false;
  reload = true;
  error = message;
}

function finish(result: ConfirmationResult) {
  pending = false;
  if (result === "confirmed") {
    close();
    return;
  }
  if (result === "unconfirmed") promptReload(labels.unconfirmed);
  else error = result.error;
}

async function confirm() {
  if (typeof action === "function" && begin()) {
    finish(await runConfirmation(action));
  }
}

const submit: SubmitFunction = ({ controller, cancel }) => {
  if (!begin()) return cancel();
  // SvelteKit skips the result callback on abort. Bound the page refresh too.
  let savedMessage: string | undefined;
  const timer = setTimeout(() => {
    controller.abort();
    promptReload(savedMessage ? labels.refreshFailed : labels.unconfirmed);
  }, CONFIRMATION_TIMEOUT_MS);
  cancelRequest = () => {
    clearTimeout(timer);
    controller.abort();
  };

  return async ({ result, update }) => {
    if (controller.signal.aborted) return;
    try {
      if (
        result.type === "failure" &&
        typeof result.data?.message === "string"
      ) {
        if (result.status === 409 && result.data.reloadRequired === true) {
          promptReload(result.data.message);
        } else {
          finish(rejected(result.status, result.data.message));
        }
        return;
      }
      if (
        result.type === "success" &&
        typeof result.data?.message === "string" &&
        (result.data.kind === "success" || result.data.variant === "default")
      ) {
        savedMessage = result.data.message;
      } else if (result.type !== "redirect") {
        finish("unconfirmed");
        return;
      }
      await update({ navigate: false, reset: false });
      if (controller.signal.aborted) return;
      if (savedMessage) toast.success(savedMessage);
      finish("confirmed");
    } catch {
      promptReload(savedMessage ? labels.refreshFailed : labels.unconfirmed);
    } finally {
      clearTimeout(timer);
      cancelRequest = undefined;
    }
  };
};
</script>

{#snippet body()}
  <AlertDialog.Heading {title} {titleId} {description} {descriptionClass} />
  {@render children?.(pending || reload)}
  {#if error}
    <Alert.Message variant="destructive">{error}</Alert.Message>
  {/if}
  {#if reload}
    <AlertDialog.Actions
      cancelLabel={labels.close}
      confirmLabel={labels.reload}
      destructive={false}
      focusConfirm
      onclick={reloadPage}
    />
  {:else}
    <AlertDialog.Actions {...buttons} {cancelLabel} {pending} pendingLabel={pendingLabel ?? labels.pending}
      onclick={typeof action === "function" ? confirm : undefined} />
  {/if}
{/snippet}

<AlertDialog.Root open={true} dismissible={!pending} onOpenChange={(open) => { if (!open && !pending) close(); }}>
  <AlertDialog.Content class="max-w-md sm:max-w-md" aria-labelledby={titleId} aria-busy={pending}>
    {#if typeof action === "string"}
      <form method="POST" {action} use:enhance={submit} class="grid min-w-0 gap-4">
        {@render body()}
      </form>
    {:else}
      {@render body()}
    {/if}
  </AlertDialog.Content>
</AlertDialog.Root>
