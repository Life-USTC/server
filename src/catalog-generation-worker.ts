export { CatalogGenerationObject } from "./lib/cloudflare/catalog-generation-object";

export default {
  fetch() {
    return new Response(null, { status: 404 });
  },
};
