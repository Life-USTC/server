import DOMPurify from "dompurify";

// Panels combine local templates, SVG icons and public catalog text.
// Keep a single boundary for every HTML fragment that reaches the page.
export function setContent(node: Element, html: string) {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ADD_ATTR: ["target", "popover", "popovertarget"],
    FORBID_TAGS: ["style", "form", "iframe", "object", "embed"],
  });
  if (fragment) node.replaceChildren(fragment);
  else node.replaceChildren();
}
