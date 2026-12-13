import * as z from "zod";
import {
  booleanQuerySchema,
  dateInputStringSchema,
  integerStringRangeSchema,
  paginationPageSizeParam,
} from "./request-schema-primitives";
import {
  createPaginatedSchema,
  dateTimeSchema,
} from "./response-schema-primitives";

const youngEventPageSizeSchema = integerStringRangeSchema({
  minimum: 1,
  maximum: 100,
  message: "pageSize must be between 1 and 100",
});

export const youngEventTimeBasisSchema = z.enum(["activity", "registration"]);

export const youngEventsQuerySchema = z.object({
  dateUnknown: booleanQuerySchema
    .optional()
    .describe(
      "Filter activities missing the selected time basis start; incompatible with date bounds.",
    ),
  active: booleanQuerySchema
    .optional()
    .describe(
      "Filter by source-active list membership, independently of the current signup window.",
    ),
  category: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe("Exact category filter, e.g. 单次项目 or 系列项目."),
  module: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "Second-classroom module code (d/z/t/m/l), short label (德/智/体/美/劳), or full label (德育/智育/体育/美育/劳育).",
    ),
  activityLevel: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe("Exact activity-level filter, e.g. 院级 or 校级."),
  search: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "Search public event names, locations and organizing units. Separate terms with spaces to require all of them. Campus abbreviations and synonyms are included.",
    ),
  organizerId: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "Legacy local organizer ID or a school: identifier from the organizer directory.",
    ),
  organizationId: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "School organization source ID. Matches the organizing unit, sponsor, or organizer role.",
    ),
  dateFrom: dateInputStringSchema
    .optional()
    .describe("Inclusive Shanghai date/time range start."),
  dateTo: dateInputStringSchema
    .optional()
    .describe("Inclusive Shanghai date/time range end."),
  timeBasis: youngEventTimeBasisSchema
    .optional()
    .describe("Date fields to use for range overlap filtering."),
  page: integerStringRangeSchema({
    minimum: 1,
    maximum: 1000,
    message: "page must be between 1 and 1000",
  }).optional(),
  pageSize: paginationPageSizeParam(youngEventPageSizeSchema),
});

export type YoungEventsQuery = z.output<typeof youngEventsQuerySchema>;

const youngOrganizationReferenceSchema = z.strictObject({
  sourceId: z.string(),
  name: z.string().nullable(),
});

export const youngEventSummarySchema = z.strictObject({
  youngId: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  department: z.string().nullable(),
  organizer: z.string().nullable(),
  organizerId: z.string().nullable(),
  organizingUnit: youngOrganizationReferenceSchema.optional(),
  status: z.string().nullable(),
  activityStatusCode: z.string().nullable(),
  signupStatusCode: z.string().nullable(),
  requiresSignup: z.boolean().nullable(),
  categoryCode: z.string().nullable(),
  moduleCode: z.string().nullable(),
  formCode: z.string().nullable(),
  activityLevelCode: z.string().nullable(),
  departmentId: z.string().nullable(),
  upstreamOrganizerIds: z.array(z.string()),
  upstreamSponsorIds: z.array(z.string()),
  tagIds: z.array(z.string()),
  signupScopeCode: z.string().nullable(),
  signupDepartmentIds: z.array(z.string()),
  requiresSignupInfo: z.boolean().nullable(),
  allowedAttachmentTypes: z.array(z.string()),
  isOnline: z.boolean().nullable(),
  onlineMeetingInfo: z.string().nullable(),
  externalSponsor: z.string().nullable(),
  location: z.string().nullable(),
  imageUrl: z.string().nullable(),
  hours: z.number().nullable(),
  capacity: z.number().int().nullable(),
  appliedCount: z.number().int().nullable(),
  startAt: dateTimeSchema.nullable(),
  endAt: dateTimeSchema.nullable(),
  conflictIntervals: z
    .array(z.strictObject({ startAt: dateTimeSchema, endAt: dateTimeSchema }))
    .optional()
    .describe(
      "Known occupied intervals; an absent or empty array does not establish availability.",
    ),
  applyStartAt: dateTimeSchema.nullable(),
  applyEndAt: dateTimeSchema.nullable(),
  isActive: z.boolean(),
  sourceMissing: z.boolean(),
  lastSeenAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema.nullable(),
  activityLevel: z.string().nullable(),
  module: z.string().nullable(),
  form: z.string().nullable(),
  grades: z.string().nullable(),
  sponsor: z.string().nullable(),
  contactName: z.string().nullable(),
  contactTel: z.string().nullable(),
  duration: z.number().nullable(),
  serviceHour: z.number().nullable(),
  sumHours: z.number().nullable(),
  sumPersons: z.number().int().nullable(),
  partakeNum: z.number().int().nullable(),
  favCount: z.number().int().nullable(),
  limitNum: z.number().int().nullable(),
  createdAtUpstream: dateTimeSchema.nullable(),
  auditedAt: dateTimeSchema.nullable(),
  updatedAtUpstream: dateTimeSchema.nullable(),
  places: z
    .array(
      z.strictObject({
        placeInfo: z.string().nullable(),
        placeSt: z.string().nullable(),
        placeEt: z.string().nullable(),
      }),
    )
    .nullable(),
});

// Long rich-text bodies stay out of list payloads: a single description can
// reach tens of kilobytes.
const youngSeriesReferenceSchema = z.strictObject({
  youngId: z.string(),
  name: z.string(),
});

export const youngEventDetailSchema = youngEventSummarySchema.extend({
  sponsors: z.array(youngOrganizationReferenceSchema).optional(),
  organizers: z.array(youngOrganizationReferenceSchema).optional(),
  seriesParent: youngSeriesReferenceSchema.nullable().optional(),
  seriesSessions: z
    .array(
      youngSeriesReferenceSchema.extend({
        startAt: dateTimeSchema.nullable(),
        endAt: dateTimeSchema.nullable(),
        location: z.string().nullable(),
      }),
    )
    .optional(),
  description: z.string().nullable(),
  participationNotes: z.string().nullable(),
  rawJson: z.json(),
});

export const youngEventStructuredDetailSchema = youngEventDetailSchema.omit({
  rawJson: true,
});

export const youngEventListMetadataSchema = z.strictObject({
  unknownDateCount: z.number().int().nonnegative(),
  source: z.strictObject({
    status: z.enum(["fresh", "stale", "unknown"]),
    lastSyncedAt: dateTimeSchema.nullable(),
  }),
});

export const paginatedYoungEventResponseSchema = createPaginatedSchema(
  youngEventSummarySchema,
).extend({ meta: youngEventListMetadataSchema });

export const youngOrganizerSummarySchema = z.strictObject({
  id: z.string(),
  sourceId: z.string().optional(),
  name: z.string(),
  normalizedName: z.string(),
  totalCount: z.number().int().nonnegative(),
  activeCount: z.number().int().nonnegative(),
  upcomingCount: z.number().int().nonnegative(),
  historyCount: z.number().int().nonnegative(),
});

export const youngOrganizersQuerySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  scope: z
    .literal("school")
    .optional()
    .describe("List organizations by school ID across all activity roles."),
  page: integerStringRangeSchema({
    minimum: 1,
    maximum: 1000,
    message: "page must be between 1 and 1000",
  }).optional(),
  pageSize: paginationPageSizeParam(youngEventPageSizeSchema),
});

export const paginatedYoungOrganizerResponseSchema = createPaginatedSchema(
  youngOrganizerSummarySchema,
);
