import type { Prisma } from "@/generated/prisma/client";
import { tableFilterValues } from "@/lib/table-filters";
import { youngCategories } from "../lib/young-event-category";
import {
  youngEventChoiceFields,
  youngEventNumberFields,
} from "../lib/young-table-filters";
import { youngOrganizerWhere } from "./young-organization-query";

export function youngNumberWhere(values: Record<string, string>, name: string) {
  if (!values[name]) return undefined;
  const value = Number(values[name]);
  switch (values[`${name}Op`]) {
    case "ne":
      return { not: value };
    case "gt":
      return { gt: value };
    case "gte":
      return { gte: value };
    case "lt":
      return { lt: value };
    case "lte":
      return { lte: value };
    case "between":
      return { gte: value, lte: Number(values[`${name}Max`]) };
    default:
      return { equals: value };
  }
}

// Match the same categories as youngWebCategory before pagination.
function categoryWhere(values: string[]): Prisma.YoungEventWhereInput {
  const matches: Prisma.YoungEventWhereInput[] = [
    {
      seriesParentYoungId: null,
      category: { in: values },
      OR: [{ categoryCode: null }, { categoryCode: { notIn: ["0", "1"] } }],
    },
  ];
  if (values.includes(youngCategories.session))
    matches.push({ seriesParentYoungId: { not: null } });
  if (values.includes(youngCategories.series))
    matches.push({ seriesParentYoungId: null, categoryCode: "1" });
  if (values.includes(youngCategories.standalone))
    matches.push({ seriesParentYoungId: null, categoryCode: "0" });
  return { OR: matches };
}

export function buildYoungTableWhere(
  values: Record<string, string>,
  statusLabels?: { statusOpen: string; statusClosed: string },
): Prisma.YoungEventWhereInput {
  const where: Prisma.YoungEventWhereInput = {};
  if (values.location)
    where.location = { contains: values.location, mode: "insensitive" };
  if (values.status) {
    const statuses: Prisma.YoungEventWhereInput[] = [
      { status: { contains: values.status, mode: "insensitive" } },
    ];
    if (statusLabels) {
      const query = values.status.toLocaleLowerCase();
      for (const isActive of [true, false]) {
        const label = isActive
          ? statusLabels.statusOpen
          : statusLabels.statusClosed;
        if (label.toLocaleLowerCase().includes(query)) {
          statuses.push({ isActive, OR: [{ status: null }, { status: "" }] });
        }
      }
    }
    where.OR = statuses;
  }
  const constraints: Prisma.YoungEventWhereInput[] = [];
  for (const name of youngEventChoiceFields) {
    const options = tableFilterValues(values[name]).map((value) =>
      name === "category" ? decodeURIComponent(value) : value,
    );
    if (name === "active") {
      if (options.length === 1) where.isActive = options[0] === "true";
    } else if (name === "category" && options.length) {
      constraints.push(categoryWhere(options));
    } else if (name === "organizerId" && options.length) {
      const organizer = youngOrganizerWhere(options);
      if (organizer.OR) constraints.push(organizer);
      else Object.assign(where, organizer);
    } else if (options.length)
      where[name] = options.length === 1 ? options[0] : { in: options };
  }
  if (constraints.length) where.AND = constraints;
  for (const name of youngEventNumberFields) {
    const condition = youngNumberWhere(values, name);
    if (condition) where[name] = condition;
  }
  if (values.startAt) {
    const start = new Date(`${values.startAt}T00:00:00+08:00`);
    const end = new Date(`${values.startAt}T23:59:59.999+08:00`);
    switch (values.startAtOp) {
      case "ne":
        where.NOT = { startAt: { gte: start, lte: end } };
        where.startAt = { not: null };
        break;
      case "gt":
        where.startAt = { gt: end };
        break;
      case "gte":
        where.startAt = { gte: start };
        break;
      case "lt":
        where.startAt = { lt: start };
        break;
      case "lte":
        where.startAt = { lte: end };
        break;
      case "between":
        where.startAt = {
          gte: start,
          lte: new Date(`${values.startAtMax}T23:59:59.999+08:00`),
        };
        break;
      default:
        where.startAt = { gte: start, lte: end };
    }
  }
  return where;
}
