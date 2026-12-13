import type { EndlessScrollLabels } from "@/lib/navigation/endless-list.svelte";
import type { TableFilterLabels } from "@/lib/table-filters";

export type AdminUserRow = {
  activeSuspension?: {
    expiresAt?: string | null;
    id?: string;
  } | null;
  createdAt: Date | string;
  email?: string | null;
  id: string;
  isAdmin: boolean;
  name?: string | null;
  username?: string | null;
};

export type AdminUsersCopy =
  typeof import("../../../../messages/en-us.json").adminUsers;

export type AdminUserFormatter = (user: AdminUserRow) => string;

export type AdminUsersCommonCopy = {
  endlessScroll: EndlessScrollLabels;
  applyFilters: string;
  tableFilters: TableFilterLabels;
  clear: string;
  home: string;
  next: string;
  previous: string;
  search: string;
};

export type AdminUsersModerationCopy =
  typeof import("../../../../messages/en-us.json").moderation;
