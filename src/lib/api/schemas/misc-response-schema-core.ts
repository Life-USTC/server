import * as z from "zod";
import { sectionCompactSchema } from "@/features/catalog/lib/academic-section-list-response-schemas";
import { subscriptionKindSchema } from "@/features/subscriptions/lib/subscription-kind";
import { todoPrioritySchema } from "@/features/todos/lib/todo-schema";
import { busCampusSchema } from "./academic-location-response-schemas";
import { dateTimeSchema } from "./response-schema-primitives";

export const viewerContextSchema = z.object({
  userId: z.string().nullable(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  isAdmin: z.boolean(),
  isAuthenticated: z.boolean(),
  isSuspended: z.boolean(),
  suspensionReason: z.string().nullable(),
  suspensionExpiresAt: dateTimeSchema.nullable(),
});

export const calendarSubscriptionSchema = z.strictObject({
  userId: z.string(),
  sections: z.array(
    sectionCompactSchema.extend({ kind: subscriptionKindSchema }),
  ),
  note: z.string(),
});

export const calendarSubscriptionWithFeedSchema =
  calendarSubscriptionSchema.extend({
    calendarPath: z
      .string()
      .nullable()
      .describe(
        "Private calendar feed path. Populated only for OAuth tokens with workspace.calendar-feed:read.",
      ),
    calendarUrl: z
      .url()
      .nullable()
      .describe(
        "Private calendar feed URL. Populated only for OAuth tokens with workspace.calendar-feed:read.",
      ),
  });

export const currentCalendarSubscriptionResponseSchema = z.strictObject({
  subscription: calendarSubscriptionWithFeedSchema.nullable(),
});

export const calendarSubscriptionResponseSchema = z.strictObject({
  subscription: calendarSubscriptionSchema.nullable(),
});

export const calendarSubscriptionAppendResponseSchema =
  calendarSubscriptionResponseSchema.extend({
    addedCount: z.number().int().nonnegative(),
    alreadySubscribedCount: z.number().int().nonnegative(),
  });

export const calendarSubscriptionRemoveResponseSchema =
  calendarSubscriptionResponseSchema;

export const calendarSubscriptionImportResponseSchema = z.strictObject({
  success: z.boolean(),
  semester: z.strictObject({
    id: z.number().int(),
    nameCn: z.string().nullable(),
    code: z.string().nullable(),
  }),
  matchedCodes: z.array(z.string()),
  unmatchedCodes: z.array(z.string()),
  ambiguousCodes: z.array(z.string()),
  sections: z.array(sectionCompactSchema),
  addedCount: z.number().int().nonnegative(),
  addedSections: z.array(sectionCompactSchema),
  alreadySubscribedCount: z.number().int().nonnegative(),
  alreadySubscribedSections: z.array(sectionCompactSchema),
  subscription: calendarSubscriptionSchema.nullable(),
});

const calendarSubscriptionResolvedSectionsSchema = z.strictObject({
  semester: z
    .strictObject({
      id: z.number().int(),
      nameCn: z.string().nullable(),
      code: z.string().nullable(),
    })
    .nullable(),
  matchedCodes: z.array(z.string()),
  unmatchedCodes: z.array(z.string()),
  matchedSectionIds: z.array(z.number().int().min(1)),
  unmatchedSectionIds: z.array(z.number().int().min(1)),
  suggestions: z.record(z.string(), z.array(z.string())),
  sections: z.array(sectionCompactSchema),
  total: z.number().int().nonnegative(),
});

export const calendarSubscriptionQueryResponseSchema =
  calendarSubscriptionResolvedSectionsSchema;

export const calendarSubscriptionBatchResponseSchema =
  calendarSubscriptionResolvedSectionsSchema.extend({
    action: z.enum(["add", "remove"]),
    addedCount: z.number().int().nonnegative(),
    removedCount: z.number().int().nonnegative(),
    unchangedCount: z.number().int().nonnegative(),
    subscription: calendarSubscriptionSchema.nullable(),
  });

export const matchSectionCodesResponseSchema = z.strictObject({
  semester: z.strictObject({
    id: z.number().int(),
    nameCn: z.string().nullable(),
    code: z.string().nullable(),
  }),
  matchedCodes: z.array(z.string()),
  unmatchedCodes: z.array(z.string()),
  suggestions: z.record(z.string(), z.array(z.string())),
  sections: z.array(sectionCompactSchema),
  total: z.number().int().nonnegative(),
});

export const workspaceLinkPinResponseSchema = z.object({
  pinnedSlugs: z.array(z.string()),
  maxPinnedLinks: z.number().int().min(1),
  error: z.string().nullable(),
});

export const meResponseSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  username: z.string().nullable(),
  isAdmin: z.boolean().nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

export const accountClientActivityResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      outcome: z.enum(["success", "denied", "failure"]),
      channel: z.enum([
        "web",
        "rest",
        "graphql",
        "mcp",
        "auth",
        "webhook",
        "system",
      ]),
      createdAt: dateTimeSchema,
      targetType: z.string().nullable(),
    }),
  ),
  nextCursor: z.string().nullable(),
});

export const todoItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string().nullable(),
  priority: todoPrioritySchema,
  completed: z.boolean(),
  dueAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

export const todoCountsSchema = z.object({
  incomplete: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
});

export const todoCompletionBatchResponseSchema = z.object({
  results: z.array(
    z.discriminatedUnion("success", [
      z.object({
        success: z.literal(true),
        todoId: z.string(),
        completed: z.boolean(),
        todo: todoItemSchema,
      }),
      z.object({
        success: z.literal(false),
        todoId: z.string(),
        completed: z.boolean(),
        error: z.object({
          code: z.enum(["not_found", "forbidden"]),
          message: z.string(),
        }),
      }),
    ]),
  ),
});

export const todoBatchDeleteResponseSchema = z.object({
  results: z.array(
    z.discriminatedUnion("success", [
      z.object({ success: z.literal(true), id: z.string() }),
      z.object({
        success: z.literal(false),
        id: z.string(),
        error: z.object({
          code: z.enum(["not_found", "forbidden"]),
          message: z.string(),
        }),
      }),
    ]),
  ),
});

export const openApiErrorSchema = z.object({
  error: z.string(),
});

export const successResponseSchema = z.object({
  success: z.boolean(),
});

export { busCampusSchema };
