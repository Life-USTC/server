/** Route-owned presentation capabilities. Authentication and data access stay in loaders. */
export type ShellTemplate =
  | "campus-map"
  | "standard"
  | "academic-detail"
  | "poster-detail"
  | "workspace"
  | "settings"
  | "home"
  | "focused";
type Presentation = {
  focused: boolean;
  detailScroll: boolean;
  edgeToEdge: boolean;
};
const templates: Record<ShellTemplate, Presentation> = {
  "campus-map": { focused: false, detailScroll: true, edgeToEdge: true },
  standard: {
    focused: false,
    detailScroll: false,
    edgeToEdge: false,
  },
  "academic-detail": {
    focused: false,
    detailScroll: true,
    edgeToEdge: true,
  },
  "poster-detail": {
    focused: false,
    detailScroll: false,
    edgeToEdge: true,
  },
  workspace: {
    focused: false,
    detailScroll: false,
    edgeToEdge: false,
  },
  settings: {
    focused: false,
    detailScroll: false,
    edgeToEdge: false,
  },
  home: {
    focused: false,
    detailScroll: false,
    edgeToEdge: false,
  },
  focused: {
    focused: true,
    detailScroll: false,
    edgeToEdge: false,
  },
};
export function shellPresentation(template: unknown): Presentation {
  const key =
    typeof template === "string" && Object.hasOwn(templates, template)
      ? (template as ShellTemplate)
      : "standard";
  return templates[key];
}
