<script lang="ts">
import AppTopbar from "#lib/components/shell/AppTopbar.svelte";
import * as Sidebar from "#lib/components/ui/sidebar/index.js";
import {
  buildLayoutCopy,
  type LayoutUserSummary,
} from "#lib/shell/layout-server-data.js";

let {
  hideSignIn = false,
  viewerLoading = false,
  user = null,
}: {
  hideSignIn?: boolean;
  viewerLoading?: boolean;
  user?: LayoutUserSummary;
} = $props();
const noop = () => {};
</script>

<Sidebar.Provider class="block min-h-0">
  <AppTopbar
    copy={buildLayoutCopy("en-us")}
    {hideSignIn}
    {viewerLoading}
    {user}
    closeMenus={noop}
    locale="en-us"
    localeMenuOpen={false}
    onOpenGlobalSearch={noop}
    globalSearchShortcutLabel="Ctrl K"
    setLocale={noop}
    setLocaleMenuOpen={noop}
    setThemeMenuOpen={noop}
    setThemeMode={noop}
    themeMenuOpen={false}
    themeMode="light"
  />
</Sidebar.Provider>
