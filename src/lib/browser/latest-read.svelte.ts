/**
 * A component-owned read. Only publish a response for the current request,
 * including during the render before the old effect is cleaned up.
 * Undefined means no result yet, null leaves the caller's retry action available.
 */
export function latestRead<Request extends object, Value>(
  getRequest: () => Request | null,
  read: (request: Request, signal: AbortSignal) => Promise<Value>,
) {
  const request = $derived(getRequest());
  let result = $state.raw<{ request: Request; value: Value | null }>();

  $effect(() => {
    const current = request;
    if (!current) return;
    const controller = new AbortController();
    const { signal } = controller;
    const publish = (value: Value | null) => {
      if (!signal.aborted) result = { request: current, value };
    };
    void read(current, signal).then(publish, () => publish(null));
    return () => controller.abort();
  });

  return {
    get value() {
      return result?.request === request ? result.value : undefined;
    },
  };
}
