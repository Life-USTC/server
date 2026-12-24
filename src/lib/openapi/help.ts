import {
  apiOperationHref,
  HTTP_METHODS,
  type OpenApiDocument,
  referencedComponents,
} from "@/features/api-docs/lib/docs-navigation";
import {
  GRAPHQL_ENDPOINT,
  GRAPHQL_SCHEMA_RESOURCE_URI,
} from "@/lib/graphql/constants";
import { helpHref } from "./help-link";
import { OPENAPI_SPEC_API_PATH } from "./spec";

const graphqlMethods = ["GET", "POST", "OPTIONS"];

// Stable names for common starting points. The full tree below is derived
// from the contract, including endpoints with no shortcut.
export const apiShortcuts = {
  current_user_url: "/api/account/profile",
  search_url: "/api/search{?q,scope,limit}",
  courses_url: "/api/catalog/courses{?search,page,pageSize}",
  course_url: "/api/catalog/courses/{jwId}",
  course_sections_url: "/api/catalog/courses/{jwId}/sections{?page,pageSize}",
  sections_url: "/api/catalog/sections{?search,semesterJwId,page,pageSize}",
  section_url: "/api/catalog/sections/{jwId}",
  teachers_url: "/api/catalog/teachers{?search,page,pageSize}",
  teacher_url: "/api/catalog/teachers/{id}",
  teacher_sections_url: "/api/catalog/teachers/{id}/sections{?page,pageSize}",
  publications_url: "/api/publications{?query,page,pageSize}",
  publication_url: "/api/publications/{id}",
  young_events_url: "/api/catalog/young-events{?search,page,pageSize}",
  bus_url: "/api/catalog/bus{?serviceDate}",
  calendar_events_url: "/api/workspace/calendar/events{?dateFrom,dateTo}",
  homeworks_url: "/api/workspace/homeworks{?page,pageSize}",
  todos_url: "/api/workspace/todos{?page,pageSize}",
  exams_url: "/api/workspace/exams{?page,pageSize}",
  graphql_url: GRAPHQL_ENDPOINT,
  mcp_url: "/api/mcp",
};

export function apiHelp(
  contract: OpenApiDocument,
  path: string,
  origin: string,
) {
  if (path !== "/api" && !path.startsWith("/api/")) return null;
  const children = new Set<string>();
  const prefix = `${path}/`;
  // GraphQL has its own schema and does not appear in the REST contract.
  for (const key of [...Object.keys(contract.paths), GRAPHQL_ENDPOINT]) {
    if (key.startsWith(prefix))
      children.add(prefix + key.slice(prefix.length).split("/")[0]);
  }
  const operations = contract.paths[path] ?? {};
  if (
    !children.size &&
    !Object.keys(operations).length &&
    path !== GRAPHQL_ENDPOINT
  )
    return null;
  const method = HTTP_METHODS.find((verb) => operations[verb]);
  const tag = method && operations[method]?.tags?.[0];
  return {
    documentation_url:
      origin +
      (method && tag && path !== "/api"
        ? apiOperationHref(tag, method, path)
        : "/api/docs"),
    openapi_url: origin + OPENAPI_SPEC_API_PATH,
    help_url: `${origin}/api{?help}`,
    ...(path === "/api" && {
      ...Object.fromEntries(
        Object.entries(apiShortcuts).map(([key, template]) => [
          key,
          origin + template,
        ]),
      ),
      usage:
        "Follow children[].help with GET. Use path templates, never credentials or real IDs. Replace placeholders only when calling the operation.",
    }),
    path,
    ...(path === GRAPHQL_ENDPOINT && {
      protocol: {
        transport: "GraphQL",
        methods: graphqlMethods,
        schema: GRAPHQL_SCHEMA_RESOURCE_URI,
        discovery:
          "Read the schema via MCP resources/read. Production introspection is disabled.",
        metadata: "/.well-known/oauth-protected-resource/api/graphql",
      },
    }),
    ...(path === "/api/mcp" && {
      protocol: {
        transport: "MCP Streamable HTTP",
        discovery:
          "Initialize the session, then call tools/list or resources/list.",
        metadata: "/.well-known/oauth-protected-resource/api/mcp",
      },
    }),
    children: [...children].sort().map((child) => ({
      path: child,
      help: origin + helpHref(child),
      methods:
        child === GRAPHQL_ENDPOINT
          ? graphqlMethods
          : HTTP_METHODS.filter((verb) => contract.paths[child]?.[verb]).map(
              (verb) => verb.toUpperCase(),
            ),
    })),
    operations,
    components: referencedComponents(contract, { [path]: operations }),
  };
}
