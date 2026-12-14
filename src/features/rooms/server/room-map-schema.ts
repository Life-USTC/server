import * as z from "zod";
import {
  normalizeRoomCode,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_PATTERN,
} from "../lib/room-code";

export const roomCodeSchema = z
  .string()
  .trim()
  .max(ROOM_CODE_MAX_LENGTH)
  .transform(normalizeRoomCode)
  .pipe(z.string().regex(ROOM_CODE_PATTERN));
export const roomMapSchema = z.strictObject({
  code: z.string(),
  building: z.string().nullable(),
  floor: z.string().nullable(),
  status: z.enum(["highlighted", "overview", "unavailable"]),
  imageUrl: z.string().nullable(),
  sourceImageUrl: z.string().nullable(),
});
export type RoomMap = z.infer<typeof roomMapSchema>;
const assetPath = z
  .string()
  .regex(/^imgs\/[A-Za-z0-9_\-/.\u3400-\u9fff]+\.png$/)
  .refine((value) => !value.includes(".."));
export const roomMapManifestSchema = z.object({
  rooms: z.array(
    z.object({
      code: roomCodeSchema,
      building: z.string(),
      floor: z.string(),
      imagePath: assetPath,
      sourceImagePath: assetPath,
    }),
  ),
});
export type RoomMapManifest = z.infer<typeof roomMapManifestSchema>;
