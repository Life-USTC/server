// A preview can finish downloading before hydration attaches the handlers.
export function createRoomMapImage() {
  let status = $state<"loading" | "failed">();

  function observe(node: HTMLImageElement) {
    const update = () => {
      status = !node.complete
        ? "loading"
        : node.naturalWidth
          ? undefined
          : "failed";
    };
    node.addEventListener("load", update);
    node.addEventListener("error", update);
    update();
    return () => {
      node.removeEventListener("load", update);
      node.removeEventListener("error", update);
    };
  }

  return {
    observe,
    get status() {
      return status;
    },
  };
}
