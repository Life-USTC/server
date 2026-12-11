<script lang="ts">
import * as Card from "#lib/components/ui/card/index.js";
import OAuthAuthorizeConsentPanel from "@/features/oauth/components/OAuthAuthorizeConsentPanel.svelte";
import OAuthErrorPage from "@/features/oauth/components/OAuthErrorPage.svelte";
import { formatOAuthMessage } from "@/features/oauth/lib/oauth-copy";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  {#if data.state === "consent"}
    <title>{formatOAuthMessage(data.copy.consentTitle, { app: data.clientName })} - Life@USTC</title>
  {/if}
</svelte:head>

{#if data.state === "error"}
  <OAuthErrorPage locale={data.locale} code={data.code} />
{:else}
  <section class="mx-auto grid min-w-0 w-full max-w-lg flex-1 place-items-center py-4 sm:py-10">
    <Card.Root class="w-full min-w-0 gap-0 py-0">
      <Card.Header class="gap-2 p-4 sm:p-6">
        <h1 class="text-balance font-semibold text-xl leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
          {formatOAuthMessage(data.copy.consentTitle, { app: data.clientName })}
        </h1>
        {#if data.clientHost || data.redirectHost}
          <dl class="grid gap-1 text-muted-foreground text-sm">
            {#if data.clientHost && data.clientHost !== data.redirectHost}
              <div class="flex flex-wrap items-baseline gap-x-2">
                <dt>{data.copy.clientHostLabel}</dt>
                <dd class="text-foreground [overflow-wrap:anywhere]" dir="ltr">{data.clientHost}</dd>
              </div>
            {/if}
            {#if data.redirectHost}
              <div class="flex flex-wrap items-baseline gap-x-2">
                <dt>{data.redirectIsLoopback ? data.copy.localRedirectHostLabel : data.copy.redirectHostLabel}</dt>
                <dd class="text-foreground [overflow-wrap:anywhere]" dir="ltr">{data.redirectHost}</dd>
              </div>
            {/if}
          </dl>
        {/if}
        {#if data.redirectIsLoopback}
          <p class="text-muted-foreground text-sm">{data.copy.loopbackRedirectWarning}</p>
        {/if}
      </Card.Header>
      <Card.Content class="grid min-w-0 gap-3 border-t p-4 sm:p-6">
        {#key data.oauthQuery}
          <OAuthAuthorizeConsentPanel
            copy={data.copy}
            oauthQuery={data.oauthQuery}
            scope={data.scope}
            scopes={data.scopes}
          />
        {/key}
      </Card.Content>
    </Card.Root>
  </section>
{/if}
