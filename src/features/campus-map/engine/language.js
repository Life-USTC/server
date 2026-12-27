// The map engine mounts only in the browser. App language changes reload
// the document, whose lang already reflects the server's locale negotiation.
export const english =
  typeof document !== "undefined" &&
  document.documentElement.lang.toLowerCase().startsWith("en");
export const t = (zh, en) => (english ? en : zh);
