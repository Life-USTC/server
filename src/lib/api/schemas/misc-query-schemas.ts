import * as z from "zod";
import { busVersionKeySchema } from "@/features/bus/lib/bus-version-key";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import {
  TODO_LIST_DEFAULT_LIMIT,
  TODO_LIST_MAX_LIMIT,
} from "@/features/todos/lib/todo-list-limits";
import { APP_LOCALES } from "@/i18n/config";
import {
  booleanQuerySchema,
  dateQuerySchema,
  integerQueryRangeSchema,
  integerStringRangeSchema,
  paginationPageSizeParam,
  todoPrioritySchema,
} from "./request-schema-primitives";

const positiveCampusIdQuerySchema = integerQueryRangeSchema({
  minimum: 1,
  message: "campus ID must be a positive integer",
});

const busNextDeparturesLimitSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 50,
  message: "limit must be between 1 and 50",
});

const publicPaginationPageSizeSchema = integerStringRangeSchema({
  minimum: 1,
  maximum: 100,
  message: "pageSize must be between 1 and 100",
});

const publicCatalogPageSchema = integerStringRangeSchema({
  minimum: 1,
  maximum: CATALOG_MAX_PAGE,
  message: `page must be between 1 and ${CATALOG_MAX_PAGE}`,
});

const subscribedSchedulesWeekdaySchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 7,
  message: "weekday must be between 1 and 7",
});

const scheduleStartMinuteSchema = integerQueryRangeSchema({
  minimum: 0,
  maximum: 1439,
  message: "schedule start minute must be between 0 and 1439",
});

const subscribedSchedulesLimitSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 300,
  message: "limit must be between 1 and 300",
});

const todoLimitSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: TODO_LIST_MAX_LIMIT,
  message: `limit must be between 1 and ${TODO_LIST_MAX_LIMIT}`,
})
  .meta({
    override: {
      type: "integer",
      format: "int64",
      minimum: 1,
      maximum: TODO_LIST_MAX_LIMIT,
    },
  })
  .describe(
    `Legacy list limit; defaults to ${TODO_LIST_DEFAULT_LIMIT} only when page and pageSize are omitted. Cannot be combined with pagination.`,
  );

const overviewHomeworkWindowDaysSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 90,
  message: "homeworkWindowDays must be between 1 and 90",
});

const compactOverviewLimitSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 50,
  message: "limit must be between 1 and 50",
});

const accountClientActivityLimitSchema = integerQueryRangeSchema({
  minimum: 1,
  maximum: 50,
  message: "limit must be between 1 and 50",
});

export const accountClientActivityQuerySchema = z.object({
  cursor: z.string().max(256).optional(),
  limit: accountClientActivityLimitSchema.optional(),
});

const busServiceDate = z.iso
  .date()
  .describe("Shanghai service date (YYYY-MM-DD). Omit for recurring patterns.")
  .optional();

export const busQuerySchema = z.object({
  serviceDate: busServiceDate,
  versionKey: busVersionKeySchema.optional(),
});

export const busRouteSearchQuerySchema = z.object({
  serviceDate: busServiceDate,
  originCampusId: positiveCampusIdQuerySchema.optional(),
  destinationCampusId: positiveCampusIdQuerySchema.optional(),
  versionKey: busVersionKeySchema.optional(),
  locale: z.enum(APP_LOCALES).optional(),
});

export const busNextDeparturesQuerySchema = z.object({
  originCampusId: positiveCampusIdQuerySchema,
  destinationCampusId: positiveCampusIdQuerySchema,
  atTime: dateQuerySchema({ dateOnlyAsShanghaiStart: true }).optional(),
  dayType: z.enum(["auto", "weekday", "saturday", "sunday"]).optional(),
  includeDeparted: booleanQuerySchema.optional(),
  limit: busNextDeparturesLimitSchema.optional(),
  versionKey: busVersionKeySchema.optional(),
  locale: z.enum(APP_LOCALES).optional(),
});

export const busPreferenceRequestSchema = z.object({
  preferredOriginCampusId: z.number().int().min(1).nullable().default(null),
  preferredDestinationCampusId: z
    .number()
    .int()
    .min(1)
    .nullable()
    .default(null),
  showDepartedTrips: z.boolean(),
});

export const catalogLinkVisitQuerySchema = z.object({
  slug: z.string().trim().min(1),
});

export const semestersQuerySchema = z.object({
  page: publicCatalogPageSchema.optional(),
  pageSize: paginationPageSizeParam(publicPaginationPageSizeSchema),
});

export const subscribedSchedulesQuerySchema = z.object({
  dateFrom: dateQuerySchema().optional(),
  dateTo: dateQuerySchema().optional(),
  weekday: subscribedSchedulesWeekdaySchema.optional(),
  startMinuteFrom: scheduleStartMinuteSchema.optional(),
  startMinuteTo: scheduleStartMinuteSchema.optional(),
  limit: subscribedSchedulesLimitSchema.optional(),
  locale: z.enum(APP_LOCALES).optional(),
});

export const compactOverviewQuerySchema = z.object({
  atTime: dateQuerySchema({ dateOnlyAsShanghaiStart: true }).optional(),
  homeworkWindowDays: overviewHomeworkWindowDaysSchema.optional(),
  limit: compactOverviewLimitSchema.optional(),
  locale: z.enum(APP_LOCALES).optional(),
});

export const actionableOverviewQuerySchema = compactOverviewQuerySchema.pick({
  atTime: true,
  locale: true,
});

export const publicUserProfileQuerySchema = z
  .object({
    username: z.string().trim().min(1).optional(),
    userId: z.string().trim().min(1).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.username && input.userId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide either username or userId, not both",
        path: ["username"],
      });
      return;
    }

    if (!input.username && !input.userId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide username or userId",
        path: ["username"],
      });
    }
  });

export const todosQuerySchema = z
  .object({
    completed: booleanQuerySchema.optional(),
    priority: todoPrioritySchema.optional(),
    dueBefore: dateQuerySchema().optional(),
    dueAfter: dateQuerySchema().optional(),
    limit: todoLimitSchema.optional(),
    page: integerQueryRangeSchema({
      minimum: 1,
      maximum: 100000,
      message: "Invalid page",
    }).optional(),
    pageSize: integerQueryRangeSchema({
      minimum: 1,
      maximum: 100,
      message: "Invalid pageSize",
    }).optional(),
  })
  .refine(
    (query) =>
      query.limit === undefined ||
      (query.page === undefined && query.pageSize === undefined),
    { message: "Use either limit or page/pageSize", path: ["limit"] },
  )
  .overwrite((query) =>
    query.page === undefined && query.pageSize === undefined
      ? { ...query, limit: query.limit ?? TODO_LIST_DEFAULT_LIMIT }
      : query,
  );

export const uploadObjectQuerySchema = z.object({
  key: z.string().trim().min(1),
});
