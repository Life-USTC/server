import { onDestroy } from "svelte";

/** Load once when needed, with explicit retry after a failed chunk download. */
export function detailPageModule<T>(
  load: () => Promise<T>,
  enabled: () => boolean = () => true,
) {
  let component = $state.raw<T | null>(null);
  let failed = $state(false);
  let disposed = false;
  let pending = false;

  async function retry() {
    if (disposed || pending || component) return;
    pending = true;
    failed = false;
    try {
      const result = await load();
      if (!disposed) component = result;
    } catch {
      if (!disposed) failed = true;
    } finally {
      pending = false;
    }
  }

  $effect(() => {
    if (enabled() && !component && !failed) void retry();
  });
  onDestroy(() => {
    disposed = true;
  });

  return {
    get component() {
      return component;
    },
    get failed() {
      return failed;
    },
    retry,
  };
}
