import { z } from "zod";
import { booleanQuerySchema } from "./request-schema-primitives";
import {
  createPaginatedSchema,
  dateTimeSchema,
} from "./response-schema-primitives";
import {
  youngNotificationSchema,
  youngWorkspaceQuerySchema,
} from "./young-workspace-schemas";

export const workspaceNotificationsQuery = youngWorkspaceQuerySchema.extend({
  delivery: booleanQuerySchema.optional(),
});
export const workspaceNotificationListSchema = createPaginatedSchema(
  youngNotificationSchema.extend({
    bodyEn: z.string().nullable(),
    href: z.string().nullable(),
    sourceId: z.string().nullable(),
    startsAt: dateTimeSchema.nullable(),
    endsAt: dateTimeSchema.nullable(),
    location: z.string().nullable(),
    roomCode: z.string().nullable(),
    coveredAt: dateTimeSchema.nullable(),
  }),
);
export const workspaceNotificationReadSchema = z.strictObject({
  id: z.string(),
  success: z.boolean(),
});
