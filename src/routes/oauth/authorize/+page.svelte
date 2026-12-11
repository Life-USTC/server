<script lang="ts">
import AppWindow from "@lucide/svelte/icons/app-window";
import Monitor from "@lucide/svelte/icons/monitor";
import PageHeader from "#lib/components/PageHeader.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import * as Card from "#lib/components/ui/card/index.js";
import OAuthAuthorizeConsentPanel from "@/features/oauth/components/OAuthAuthorizeConsentPanel.svelte";
import OAuthErrorPage from "@/features/oauth/components/OAuthErrorPage.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  {#if data.state === "consent"}
    <title>{data.copy.authorize} - Life@USTC</title>
  {/if}
</svelte:head>

{#if data.state === "error"}
  <OAuthErrorPage locale={data.locale} code={data.code} />
{:else}
  <section class="mx-auto grid min-h-[calc(100dvh-14rem)] w-full max-w-xl content-center py-6 sm:py-10">
    <Card.Root class="gap-0 py-0">
      <Card.Header class="gap-4 p-4 sm:p-6">
        <PageHeader title={data.copy.authorize} titleClass="text-2xl" />
        <div class="grid gap-3 rounded-lg bg-subtle p-3 sm:p-4">
          <div class="flex min-w-0 items-center gap-3">
            <div class="grid size-10 shrink-0 place-items-center rounded-lg border bg-card">
              <AppWindow class="size-5 text-muted-foreground" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <p class="text-muted-foreground text-xs">{data.copy.requestingApp}</p>
              <p class="font-medium text-base [overflow-wrap:anywhere]">{data.clientName}</p>
            </div>
          </div>
          {#if data.clientHost || data.redirectHost}
            <dl class="grid min-w-0 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
              {#if data.clientHost}
                <div class="min-w-0">
                  <dt class="text-muted-foreground">{data.copy.clientHostLabel}</dt>
                  <dd class="font-mono text-xs [overflow-wrap:anywhere]" dir="ltr">{data.clientHost}</dd>
                </div>
              {/if}
              {#if data.redirectHost}
                <div class="min-w-0">
                  <dt class="text-muted-foreground">{data.copy.redirectHostLabel}</dt>
                  <dd class="font-mono text-xs [overflow-wrap:anywhere]" dir="ltr">{data.redirectHost}</dd>
                </div>
              {/if}
            </dl>
          {/if}
        </div>
        {#if data.redirectIsLoopback}
          <Alert.Root>
            <Monitor aria-hidden="true" />
            <Alert.Description>{data.copy.loopbackRedirectWarning}</Alert.Description>
          </Alert.Root>
        {/if}
      </Card.Header>
      <Card.Content class="grid min-w-0 gap-4 border-t p-4 sm:p-6">
        <OAuthAuthorizeConsentPanel
          copy={data.copy}
          locale={data.locale}
          oauthQuery={data.oauthQuery}
          scope={data.scope}
          scopes={data.scopes}
        />
      </Card.Content>
    </Card.Root>
  </section>
{/if}
