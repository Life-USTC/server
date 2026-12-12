<script lang="ts">
import { page as routePage } from "$app/state";
import RouteErrorCard from "./_components/RouteErrorCard.svelte";

function contextualBackHref(pathname: string) {
  const catalog = pathname.match(
    /^\/catalog\/(courses|sections|teachers)\/[^/]+/,
  );
  if (catalog) return `/catalog/${catalog[1]}`;
  if (pathname === "/catalog/teachers") return pathname;
  if (pathname.startsWith("/account/settings"))
    return "/account/settings/profile";

  return "/";
}
</script>

<RouteErrorCard backHref={contextualBackHref(routePage.url.pathname)} />
