// Keep only one active request. A search can be superseded by a different
// query or by selecting a place while the first response is still in flight.
export function recordLoader(signal, accept, refresh) {
  let key = "",
    timer,
    active,
    next = null,
    failed = false,
    pending = false;
  function cancel() {
    clearTimeout(timer);
    active?.abort();
    active = null;
    pending = false;
  }
  signal.addEventListener("abort", cancel, { once: true });
  async function request() {
    const controller = new AbortController();
    active = controller;
    pending = true;
    const params = new URLSearchParams(key);
    if (next) params.set("offset", next);
    try {
      const response = await fetch("/campus/map/records?" + params, {
        signal: controller.signal,
      });
      if (!response.ok) throw Error("Public map records unavailable");
      const data = await response.json();
      if (active !== controller) return;
      accept(data);
      next = data.next;
      failed = false;
    } catch (error) {
      if (active !== controller) return;
      failed = true;
      console.warn(error);
    } finally {
      if (active === controller) {
        pending = false;
        active = null;
        refresh();
      }
    }
  }
  return {
    select(query, place, children) {
      const params = new URLSearchParams();
      if (query?.trim()) params.set("q", query.trim().slice(0, 90));
      else if (place) {
        params.append("place", place);
        for (const id of children) params.append("place", id);
      }
      if (key === params.toString()) return;
      cancel();
      key = params.toString();
      failed = false;
      next = null;
      if (key) timer = setTimeout(request, query ? 180 : 0);
    },
    get action() {
      return failed ? "重试加载相关内容" : next ? "加载更多相关内容" : "";
    },
    more() {
      if (!pending && (failed || next)) void request();
    },
  };
}
