<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import CircleUserRound from "@lucide/svelte/icons/circle-user-round";
import Fingerprint from "@lucide/svelte/icons/fingerprint";
import { onMount } from "svelte";
import {
  isPasskeySupported,
  passkeyAuthClient,
  passkeyClientErrorKind,
} from "#lib/auth/passkey-client.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Card from "#lib/components/ui/card/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import { redirectWithExternalFallback } from "#lib/navigation/redirect.js";
import SignInProviderMark from "@/features/auth/components/SignInProviderMark.svelte";
import { enhance, type SubmitFunction } from "$app/forms";
import type { ActionData, PageData } from "./$types";

let { data, form }: { data: PageData; form: ActionData } = $props();

let pendingProviderId = $state<string | null>(null);
let passkeyError = $state<string | null>(null);
let passkeyPending = $state(false);
let passkeySupported = $state(false);

const primaryProviders = $derived(
  data.providers.filter((provider) => !provider.debug),
);
const debugProviders = $derived(
  data.providers.filter((provider) => provider.debug),
);

const optionClass =
  "grid h-full min-h-11 grid-cols-[1.25rem_minmax(0,1fr)_1rem] gap-2 rounded-lg px-3 py-2";

onMount(() => {
  passkeySupported = isPasskeySupported();
});

async function signInWithPasskey() {
  if (!passkeySupported || passkeyPending) return;

  passkeyError = null;
  passkeyPending = true;
  try {
    const result = await passkeyAuthClient.signIn.passkey();
    if (result.error) {
      passkeyError =
        passkeyClientErrorKind(result.error) === "cancelled"
          ? data.copy.passkeyCancelled
          : data.copy.passkeyError;
      return;
    }
    await redirectWithExternalFallback(data.callbackUrl);
  } catch {
    passkeyError = data.copy.passkeyError;
  } finally {
    passkeyPending = false;
  }
}

function signInAction(providerId: string): SubmitFunction {
  return () => {
    pendingProviderId = providerId;
    return async ({ result, update }) => {
      try {
        if (result.type === "redirect") {
          await redirectWithExternalFallback(result.location);
        } else {
          await update({ navigate: false, reset: false });
        }
      } finally {
        pendingProviderId = null;
      }
    };
  };
}
</script>

{#snippet providerButton(provider: PageData["providers"][number])}
  <form
    class="flex min-w-0"
    method="POST"
    use:enhance={signInAction(provider.id)}
  >
    <input type="hidden" name="providerId" value={provider.id} />
    <input type="hidden" name="callbackUrl" value={data.callbackUrl} />
    <Button
      class={optionClass}
      disabled={Boolean(pendingProviderId) || passkeyPending}
      size="block"
      type="submit"
      variant="outline"
    >
      <span class="grid size-5 shrink-0 place-items-center">
        {#if pendingProviderId === provider.id}
          <Spinner data-icon="inline-start" />
        {:else if provider.debug}
          <CircleUserRound class="size-5" aria-hidden="true" />
        {:else}
          <SignInProviderMark label={provider.name} providerId={provider.id} />
        {/if}
      </span>
      <span class="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">{provider.label}</span>
      {#if !provider.debug}
        <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
      {/if}
    </Button>
  </form>
{/snippet}

<svelte:head><title>{data.copy.title} - Life@USTC</title></svelte:head>

<section class="mx-auto grid w-full min-w-0 max-w-sm flex-1 place-items-center py-6 sm:py-10">
  <Card.Root class="w-full min-w-0 gap-4">
    <Card.Header class="gap-1.5">
      <h1 class="font-semibold text-2xl leading-tight tracking-tight">{data.copy.title}</h1>
      {#if data.copy.guidance}
        <Card.Description>{data.copy.guidance}</Card.Description>
      {/if}
    </Card.Header>
    <Card.Content class="grid min-w-0 gap-4">
      {#if passkeyError || form?.message || data.error}
        <Alert.Message variant="destructive">
          {passkeyError ?? form?.message ?? (data.error === "OAuthAccountNotLinked" ? data.copy.errorAccountNotLinked : data.copy.errorGeneric)}
        </Alert.Message>
      {/if}
      <div class="grid min-w-0 auto-rows-fr gap-2">
        {#each primaryProviders as provider (provider.id)}
          {@render providerButton(provider)}
        {/each}
        {#if passkeySupported}
          <Button
            class={optionClass}
            disabled={passkeyPending || Boolean(pendingProviderId)}
            onclick={signInWithPasskey}
            size="block"
            variant="outline"
          >
            <span class="grid size-5 shrink-0 place-items-center">
              {#if passkeyPending}
                <Spinner data-icon="inline-start" />
              {:else}
                <Fingerprint class="size-5" aria-hidden="true" />
              {/if}
            </span>
            <span class="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">
              {passkeyPending ? data.copy.passkeyPending : data.copy.passkeySignIn}
            </span>
          </Button>
        {/if}
      </div>
      {#if data.showDebugProviders && debugProviders.length > 0}
        <div class="grid min-w-0 gap-2 border-t pt-3">
          <p class="text-muted-foreground text-xs">{data.copy.devDebugHint}</p>
          <div class="grid min-w-0 auto-rows-fr gap-2">
            {#each debugProviders as provider (provider.id)}
              {@render providerButton(provider)}
            {/each}
          </div>
        </div>
      {/if}
      <p class="min-w-0 break-words text-muted-foreground text-xs leading-5">
        {data.copy.termsNotice.beforeTerms}<a class="whitespace-nowrap text-primary-text underline" href="/terms">{data.copy.termsNotice.terms}</a>{data.copy.termsNotice.between}<a class="whitespace-nowrap text-primary-text underline" href="/privacy">{data.copy.termsNotice.privacy}</a>{data.copy.termsNotice.afterPrivacy}
      </p>
    </Card.Content>
  </Card.Root>
</section>
