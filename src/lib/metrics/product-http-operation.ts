import { directoryLists } from "../navigation/directory";
import type { FeatureOperation } from "./feature-operation";

// Only closed route templates and methods may become product dimensions.
// Map data fetches, images and bootstrap requests are passive traffic.
const routes: Readonly<
  Record<string, Readonly<Record<string, FeatureOperation>>>
> = {
  "/account/settings": {
    GET: { feature: "account.profile", operation: "view" },
  },
  "/account/settings/:id": {
    GET: { feature: "account.profile", operation: "view" },
  },
  "/api/account/client-activity": {
    GET: { feature: "account.client-activity", operation: "list" },
  },
  "/api/account/preferences": {
    POST: { feature: "account.profile", operation: "update" },
  },
  "/api/account/profile": {
    GET: { feature: "account.profile", operation: "get" },
  },
  "/api/catalog/bus": { GET: { feature: "catalog.bus", operation: "get" } },
  "/api/catalog/bus/calendar": {
    GET: { feature: "catalog.bus", operation: "list" },
  },
  "/api/catalog/bus/calendar/next": {
    GET: { feature: "catalog.bus", operation: "get" },
  },
  "/api/catalog/bus/next": {
    GET: { feature: "catalog.bus", operation: "get" },
  },
  "/api/catalog/bus/routes": {
    GET: { feature: "catalog.bus", operation: "list" },
  },
  "/api/catalog/links": { GET: { feature: "catalog.link", operation: "list" } },
  "/api/catalog/links/resolve": {
    GET: { feature: "catalog.link", operation: "get" },
  },
  "/api/catalog/rooms/:id/map": {
    GET: { feature: "campus.room", operation: "get" },
  },
  "/api/catalog/schedules": {
    GET: { feature: "catalog.schedule", operation: "list" },
  },
  "/api/catalog/semesters": {
    GET: { feature: "catalog.semester", operation: "list" },
  },
  "/api/catalog/semesters/:id/section-index": {
    GET: { feature: "catalog.semester", operation: "list" },
  },
  "/api/catalog/semesters/current": {
    GET: { feature: "catalog.semester", operation: "get" },
  },
  "/api/catalog/weather": {
    GET: { feature: "catalog.weather", operation: "get" },
  },
  "/api/catalog/young-events": {
    GET: { feature: "catalog.event", operation: "list" },
  },
  "/api/catalog/young-events/:id": {
    GET: { feature: "catalog.event", operation: "get" },
  },
  "/api/catalog/young-events/by-id/:id": {
    GET: { feature: "catalog.event", operation: "get" },
  },
  "/api/catalog/young-organizers": {
    GET: { feature: "catalog.organizer", operation: "list" },
  },
  "/api/catalog/young-organizers/:id": {
    GET: { feature: "catalog.organizer", operation: "get" },
  },
  "/api/community/comments": {
    GET: { feature: "community.comment", operation: "list" },
    POST: { feature: "community.comment", operation: "create" },
  },
  "/api/community/comments/:id": {
    GET: { feature: "community.comment", operation: "get" },
    PATCH: { feature: "community.comment", operation: "update" },
    DELETE: { feature: "community.comment", operation: "delete" },
  },
  "/api/community/comments/:id/reactions": {
    POST: { feature: "community.reaction", operation: "update" },
    DELETE: { feature: "community.reaction", operation: "delete" },
  },
  "/api/community/comments/:id/replies": {
    GET: { feature: "community.comment", operation: "list" },
  },
  "/api/community/comments/batch": {
    DELETE: { feature: "community.comment", operation: "batch" },
  },
  "/api/community/descriptions": {
    GET: { feature: "community.description", operation: "get" },
    POST: { feature: "community.description", operation: "update" },
  },
  "/api/community/users/:id": {
    GET: { feature: "community.user", operation: "get" },
  },
  "/api/publications": {
    GET: { feature: "publication.article", operation: "list" },
  },
  "/api/publications/:id": {
    GET: { feature: "publication.article", operation: "get" },
  },
  "/api/publications/sources": {
    GET: { feature: "publication.source", operation: "list" },
  },
  "/api/workspace/bus-preferences": {
    GET: { feature: "workspace.bus-preferences", operation: "get" },
    POST: { feature: "workspace.bus-preferences", operation: "update" },
  },
  "/api/workspace/calendar/events": {
    GET: { feature: "workspace.calendar", operation: "list" },
  },
  "/api/workspace/exams": {
    GET: { feature: "workspace.exam", operation: "list" },
  },
  "/api/workspace/link-pins": {
    GET: { feature: "workspace.link-pin", operation: "list" },
    POST: { feature: "workspace.link-pin", operation: "update" },
  },
  "/api/workspace/link-pins/batch": {
    POST: { feature: "workspace.link-pin", operation: "batch" },
  },
  "/api/workspace/notice-keywords": {
    GET: { feature: "workspace.notice-keyword", operation: "list" },
    PUT: { feature: "workspace.notice-keyword", operation: "update" },
  },
  "/api/workspace/notification-preferences": {
    GET: { feature: "workspace.notification-preference", operation: "get" },
    PUT: { feature: "workspace.notification-preference", operation: "update" },
  },
  "/api/workspace/notifications": {
    GET: { feature: "workspace.notification", operation: "list" },
  },
  "/api/workspace/notifications/:id/read": {
    POST: { feature: "workspace.notification", operation: "update" },
  },
  "/api/workspace/notifications/qq": {
    GET: { feature: "workspace.notification", operation: "list" },
  },
  "/api/workspace/reminders": {
    GET: { feature: "workspace.reminder", operation: "list" },
    POST: { feature: "workspace.reminder", operation: "create" },
  },
  "/api/workspace/reminders/:id": {
    PUT: { feature: "workspace.reminder", operation: "update" },
    DELETE: { feature: "workspace.reminder", operation: "delete" },
  },
  "/api/workspace/saved-items": {
    GET: { feature: "workspace.saved-item", operation: "list" },
  },
  "/api/workspace/saved-items/:id/:id": {
    GET: { feature: "workspace.saved-item", operation: "get" },
    PUT: { feature: "workspace.saved-item", operation: "update" },
    DELETE: { feature: "workspace.saved-item", operation: "delete" },
  },
  "/api/workspace/schedules": {
    GET: { feature: "workspace.schedule", operation: "list" },
  },
  "/api/workspace/todos": {
    GET: { feature: "workspace.todo", operation: "list" },
    POST: { feature: "workspace.todo", operation: "create" },
  },
  "/api/workspace/todos/:id": {
    GET: { feature: "workspace.todo", operation: "get" },
    PATCH: { feature: "workspace.todo", operation: "update" },
    DELETE: { feature: "workspace.todo", operation: "delete" },
  },
  "/api/workspace/todos/batch": {
    PATCH: { feature: "workspace.todo", operation: "batch" },
    DELETE: { feature: "workspace.todo", operation: "batch" },
  },
  "/api/workspace/uploads": {
    GET: { feature: "workspace.upload", operation: "list" },
    POST: { feature: "workspace.upload", operation: "create" },
  },
  "/api/workspace/uploads/:id": {
    PATCH: { feature: "workspace.upload", operation: "update" },
    DELETE: { feature: "workspace.upload", operation: "delete" },
  },
  "/api/workspace/uploads/:id/download": {
    GET: { feature: "workspace.upload", operation: "get" },
  },
  "/api/workspace/uploads/complete": {
    POST: { feature: "workspace.upload", operation: "update" },
  },
  "/api/workspace/weather-reminders": {
    GET: { feature: "workspace.weather-reminder", operation: "get" },
    PUT: { feature: "workspace.weather-reminder", operation: "update" },
  },
  "/api/workspace/young-event-subscriptions": {
    GET: { feature: "workspace.event-subscription", operation: "list" },
  },
  "/api/workspace/young-event-subscriptions/:id": {
    PUT: { feature: "workspace.event-subscription", operation: "update" },
    GET: { feature: "workspace.event-subscription", operation: "get" },
  },
  "/api/workspace/young-notifications": {
    GET: { feature: "workspace.event-notification", operation: "list" },
  },
  "/api/workspace/young-notifications/:id/read": {
    POST: { feature: "workspace.event-notification", operation: "update" },
  },
  "/api/workspace/young-organizer-subscriptions": {
    GET: { feature: "workspace.organizer-subscription", operation: "list" },
  },
  "/api/workspace/young-organizer-subscriptions/:id": {
    PUT: { feature: "workspace.organizer-subscription", operation: "update" },
    GET: { feature: "workspace.organizer-subscription", operation: "get" },
  },
  "/campus": { GET: { feature: "campus.directory", operation: "view" } },
  "/campus/map": { GET: { feature: "campus.map", operation: "view" } },
  "/catalog/bus": { GET: { feature: "catalog.bus", operation: "view" } },
  "/catalog/exams": { GET: { feature: "catalog.exam", operation: "view" } },
  "/catalog/links": { GET: { feature: "catalog.link", operation: "view" } },
  "/catalog/weather": {
    GET: { feature: "catalog.weather", operation: "view" },
  },
  "/catalog/young-organizers": {
    GET: { feature: "catalog.organizer", operation: "view" },
  },
  "/catalog/young-organizers/:id": {
    GET: { feature: "catalog.organizer", operation: "view" },
  },
  "/activities": {
    GET: { feature: "catalog.event", operation: "view" },
  },
  "/activities/:id": {
    GET: { feature: "catalog.event", operation: "view" },
  },
  "/activities/calendar": {
    GET: { feature: "catalog.event", operation: "view" },
  },
  "/catalog/young-events": {
    GET: { feature: "catalog.event", operation: "view" },
  },
  "/catalog/young-events/:id": {
    GET: { feature: "catalog.event", operation: "view" },
  },
  "/catalog/young-events/calendar": {
    GET: { feature: "catalog.event", operation: "view" },
  },
  "/catalog/young-events/organizers": {
    GET: { feature: "catalog.organizer", operation: "view" },
  },
  "/catalog/young-events/organizers/:id": {
    GET: { feature: "catalog.organizer", operation: "view" },
  },
  "/community/comments/:id": {
    GET: { feature: "community.comment", operation: "view" },
  },
  "/community/users/:id": {
    GET: { feature: "community.user", operation: "view" },
  },
  "/news": { GET: { feature: "publication.article", operation: "view" } },
  "/news/:id": { GET: { feature: "publication.article", operation: "view" } },
  "/news/sources": {
    GET: { feature: "publication.source", operation: "view" },
  },
  "/notices": { GET: { feature: "publication.article", operation: "view" } },
  "/notices/:id": {
    GET: { feature: "publication.article", operation: "view" },
  },
  "/notices/sources": {
    GET: { feature: "publication.source", operation: "view" },
  },
  "/workspace/calendar": {
    GET: { feature: "workspace.calendar", operation: "view" },
  },
  "/workspace/exams": { GET: { feature: "workspace.exam", operation: "view" } },
  "/workspace/notice-keywords": {
    GET: { feature: "workspace.notice-keyword", operation: "view" },
  },
  "/workspace/notifications": {
    GET: { feature: "workspace.notification", operation: "view" },
  },
  "/workspace/reminders": {
    GET: { feature: "workspace.reminder", operation: "view" },
  },
  "/workspace/subscriptions/activities": {
    GET: { feature: "workspace.event-subscription", operation: "view" },
  },
  "/workspace/todos": { GET: { feature: "workspace.todo", operation: "view" } },
  "/workspace/uploads": {
    GET: { feature: "workspace.upload", operation: "view" },
  },
};

const parameterized = Object.keys(routes)
  .filter((path) => path.includes(":id"))
  .map((path) => ({
    path,
    pattern: new RegExp("^" + path.replaceAll(":id", "[^/]+") + "$"),
  }));

const savedDirectories = new Set(
  Object.entries(directoryLists)
    .filter(([, v]) => v[0] === "saved")
    .map(([path]) => path),
);

export function productHttpOperation(
  path: string,
  method: string,
  params: URLSearchParams,
): FeatureOperation | null {
  if (
    method === "GET" &&
    savedDirectories.has(path) &&
    params.get("list") === "saved"
  )
    return { feature: "workspace.saved-item", operation: "view" };
  if (
    path === "/community/comments/guide" ||
    path === "/api/catalog/young-events/images"
  )
    return null;
  const key = Object.hasOwn(routes, path)
    ? path
    : parameterized.find(({ pattern }) => pattern.test(path))?.path;
  if (!key || !Object.hasOwn(routes[key], method)) return null;
  return routes[key][method];
}
