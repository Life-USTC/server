export const HTTP_METHODS = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
] as const;

type HttpMethod = (typeof HTTP_METHODS)[number];

type OpenApiOperation = {
  description?: string;
  operationId?: string;
  "x-retired"?: boolean;
  summary?: string;
  tags?: string[];
};

type OpenApiPathItem = {
  parameters?: unknown;
} & Partial<Record<HttpMethod | "trace", OpenApiOperation>>;

export type OpenApiDocument = {
  components?: Record<string, unknown>;
  info: Record<string, unknown> & { title?: string };
  openapi: string;
  paths: Record<string, OpenApiPathItem>;
  servers?: unknown[];
  tags?: Array<{
    description?: string;
    name: string;
    "x-displayName"?: string;
  }>;
  "x-tagGroups"?: Array<{ name: string; tags: string[] }>;
};

export type ApiDocsOperation = {
  href: string;
  method: HttpMethod;
  path: string;
  retired: boolean;
  summary: string;
};

export type ApiDocsTag = {
  description: string;
  displayName: string;
  href: string;
  name: string;
  operations: ApiDocsOperation[];
  slug: string;
};

export type ApiDocsGroup = {
  name: string;
  tags: ApiDocsTag[];
};

const DOCS_BASE_PATH = "/api/docs";

type DocsLocation = Pick<URL, "pathname" | "hash">;

export type ApiDocsIndex = {
  document: OpenApiDocument;
  groups: ApiDocsGroup[];
};

export function getApiDocsSelection(
  { document, groups }: ApiDocsIndex,
  url: DocsLocation,
) {
  const tags = groups.flatMap((group) => group.tags);
  const fallbackTag = tags[0];

  if (!fallbackTag) return { activeHref: DOCS_BASE_PATH, document };

  const route = parseDocsPath(url);
  const tag =
    tags.find((candidate) => candidate.slug === route.tagSlug) ?? fallbackTag;
  const operation = tag.operations.find(
    (candidate) =>
      candidate.method === route.method && candidate.path === route.apiPath,
  );

  return {
    activeHref: operation?.href ?? tag.href,
    operation,
    document: filterOpenApiDocument(document, tag, operation),
  };
}

export function filterApiDocsGroups(groups: ApiDocsGroup[], query: string) {
  const input = query.trim().toLowerCase();
  if (!input) return groups;

  const terms = input.split(/\s+/);
  return groups.flatMap((group) => {
    const tags = group.tags.flatMap((tag) => {
      const category = [group.name, tag.name, tag.displayName].join(" ");
      const operations = tag.operations.filter(({ method, path, summary }) => {
        const text = [category, path, summary].join(" ").toLowerCase();
        return terms.every((term) =>
          isHttpMethod(term) ? method === term : text.includes(term),
        );
      });
      return operations.length ? [{ ...tag, operations }] : [];
    });
    return tags.length ? [{ ...group, tags }] : [];
  });
}

function slugifyDocsSegment(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function apiOperationHref(tag: string, method: string, path: string) {
  return `${DOCS_BASE_PATH}/tag/${slugifyDocsSegment(tag)}/${method.toUpperCase()}${encodeApiPath(path)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function indexApiDocs(document: OpenApiDocument): ApiDocsIndex {
  if (
    typeof document?.openapi !== "string" ||
    !document.openapi.trim() ||
    !isRecord(document.info) ||
    !isRecord(document.paths)
  ) {
    throw new Error("Incomplete OpenAPI document");
  }

  const tags = new Map<string, ApiDocsTag>();
  for (const tag of document.tags ?? []) {
    const slug = slugifyDocsSegment(tag.name);
    tags.set(tag.name, {
      description: tag.description ?? "",
      displayName: tag["x-displayName"] ?? tag.name,
      href: `${DOCS_BASE_PATH}/tag/${slug}`,
      name: tag.name,
      operations: [],
      slug,
    });
  }

  for (const [path, pathItem] of Object.entries(document.paths)) {
    if (!isRecord(pathItem)) throw new Error("Invalid OpenAPI path item");
    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (!operation) continue;
      const names = operation.tags ?? [];
      if (
        !Array.isArray(names) ||
        names.some((name) => typeof name !== "string")
      ) {
        throw new Error("Invalid OpenAPI operation tags");
      }
      const tag = names[0] ? tags.get(names[0]) : undefined;
      if (!tag) continue;
      const summary = operation.summary ?? operation.operationId ?? path;
      tag.operations.push({
        href: apiOperationHref(tag.name, method, path),
        method,
        path,
        retired: operation["x-retired"] === true,
        summary,
      });
    }
  }

  const groupedTags = new Set<string>();
  const groups =
    document["x-tagGroups"]?.flatMap((group) => {
      const groupTags = group.tags
        .map((tagName) => tags.get(tagName))
        .filter((tag): tag is ApiDocsTag => Boolean(tag));
      for (const tag of groupTags) groupedTags.add(tag.name);
      return groupTags.length ? [{ name: group.name, tags: groupTags }] : [];
    }) ?? [];

  const ungroupedTags = [...tags.values()].filter(
    (tag) => !groupedTags.has(tag.name) && tag.operations.length,
  );
  if (ungroupedTags.length) groups.push({ name: "Other", tags: ungroupedTags });

  return { document, groups };
}

function filterOpenApiDocument(
  document: OpenApiDocument,
  tag: ApiDocsTag,
  operation?: ApiDocsOperation,
): OpenApiDocument {
  const { openapi, info, servers } = document;

  if (operation) {
    const { method, path } = operation;
    const item = document.paths[path];
    // Scalar adds a tag overview and an endpoint list even for a single tagged
    // operation. Keep that context on group pages and in the original schema.
    const paths: OpenApiDocument["paths"] = {
      [path]: {
        parameters: item.parameters,
        [method]: { ...item[method], tags: [] },
      },
    };
    return {
      openapi,
      info: {
        ...info,
        title: `${method.toUpperCase()} ${path}`,
        description: undefined,
      },
      servers,
      paths,
      components: referencedComponents(document, paths),
    };
  }

  const paths: OpenApiDocument["paths"] = {};
  for (const [path, pathItem] of Object.entries(document.paths)) {
    const filteredPathItem: OpenApiPathItem = {};
    if (pathItem.parameters) filteredPathItem.parameters = pathItem.parameters;

    for (const method of HTTP_METHODS) {
      const candidate = pathItem[method];
      // Group pages share one tester setting. Keep retired operations on their own read-only pages.
      if (
        candidate?.tags?.includes(tag.name) &&
        candidate["x-retired"] !== true
      ) {
        filteredPathItem[method] = candidate;
      }
    }

    if (HTTP_METHODS.some((method) => filteredPathItem[method])) {
      paths[path] = filteredPathItem;
    }
  }

  return {
    openapi,
    info: { ...info, title: tag.displayName },
    servers,
    paths,
    components: referencedComponents(document, paths),
    tags: [
      {
        name: tag.name,
        description: tag.description,
      },
    ],
    "x-tagGroups": [{ name: tag.displayName, tags: [tag.name] }],
  };
}

// Scalar processes every schema it receives, even with the models list hidden.
// Only narrow references we can resolve in the generated OpenAPI 3.0 document.
export function referencedComponents(
  { components, openapi }: OpenApiDocument,
  paths: OpenApiDocument["paths"],
) {
  if (!openapi.startsWith("3.0.") || !isRecord(components?.schemas))
    return components;

  const used: Record<string, Record<string, unknown>> = {};
  for (const [kind, entries] of Object.entries(components)) {
    if (kind === "securitySchemes") continue;
    if ((kind !== "schemas" && kind !== "responses") || !isRecord(entries))
      return components;
    used[kind] = Object.create(null);
  }
  const pending: unknown[] = [paths, components.securitySchemes];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== "object") continue;
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref") {
        if (typeof value !== "string") return components;
        const ref = /^#\/components\/(schemas|responses)\/([\w.-]+)$/.exec(
          value,
        );
        if (!ref) return components;
        const [, kind, name] = ref;
        const entries = components[kind];
        if (!isRecord(entries) || !Object.hasOwn(entries, name))
          return components;
        if (Object.hasOwn(used[kind], name)) continue;
        used[kind][name] = entries[name];
        pending.push(entries[name]);
      } else if (key === "discriminator" || key.startsWith("$")) {
        return components;
      } else if (value && typeof value === "object") {
        pending.push(value);
      }
    }
  }

  return { ...components, ...used };
}

function parseDocsPath({ pathname, hash }: DocsLocation) {
  const docsPath = pathname.startsWith(`${DOCS_BASE_PATH}/`)
    ? pathname.slice(DOCS_BASE_PATH.length + 1)
    : "";
  const [kind, tagSlug, ...route] = docsPath
    .split("/")
    .filter(Boolean)
    .map(decodeSegment);
  if (kind !== "tag") return {};

  // Scalar shares operations as #tag/<slug>/<method>/<path> on a group page.
  // An explicit endpoint in the host route takes precedence.
  const [verb, ...parts] =
    !route.length && hash.startsWith("#tag/")
      ? hash.split("/").slice(2).map(decodeSegment)
      : route;
  const method = verb?.toLowerCase();
  return {
    apiPath: parts.length ? `/${parts.join("/")}` : undefined,
    method: isHttpMethod(method) ? method : undefined,
    tagSlug,
  };
}

function encodeApiPath(path: string) {
  return path
    .split("/")
    .map((segment) => (segment ? encodeURIComponent(segment) : ""))
    .join("/");
}

function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function isHttpMethod(method: string | undefined): method is HttpMethod {
  return HTTP_METHODS.some((candidate) => candidate === method);
}
