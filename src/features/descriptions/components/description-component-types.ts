import type { AppLocale } from "@/i18n/config";
import type messages from "../../../../messages/en-us.json";
import type {
  DescriptionPayload,
  DescriptionTargetType,
} from "../lib/description-payload-types";

export type DescriptionCopy = typeof messages.descriptions &
  Pick<typeof messages.editor, "draftSignedOut" | "draftAccountChanged">;

export type DescriptionCardProps = {
  targetType: DescriptionTargetType;
  targetId: number | string;
  initialData: DescriptionPayload;
  locale: AppLocale;
  heading: string;
  copy: DescriptionCopy;
};
