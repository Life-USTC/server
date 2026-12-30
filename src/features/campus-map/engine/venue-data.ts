import source from "../data/venue.json";
import type {
  DirectoryOverride,
  SuppressedVenue,
  VenueChild,
} from "./directory-model";

type VenueLabels = Readonly<Partial<Record<string, string>>>;
type TimeRange = [start: string, end: string];
type EvidenceLink = [title: string, href: string];

export interface PublishedHours {
  label: string;
  periods?: TimeRange[];
  fromDate?: string;
  toDate?: string;
  closedWeekdays?: number[];
  excludeBreaks?: boolean;
  state?: string;
  confidence?: string;
}

interface ClassroomStatus {
  state: string;
  detail: string;
  kind: string;
}

export interface ClassroomRule extends ClassroomStatus {
  title: string;
  source: number;
  from: string;
  until: string;
  targets: string[];
  allowLevels?: string[];
  allowPrefixes?: string[];
  fallback?: ClassroomStatus;
}

interface VenuePlace {
  notes?: string[];
  evidence?: EvidenceLink[];
  hours?: PublishedHours[];
}

interface VenuePolicy {
  shortLabels: VenueLabels;
  priority: string[];
  labelPriority: string[];
  overrides: Readonly<Record<string, DirectoryOverride>>;
  places: Readonly<Partial<Record<string, VenuePlace>>>;
  classroomRules: ClassroomRule[];
  classroomIndex: string[];
  suppressed: Readonly<Record<string, SuppressedVenue>>;
  categories: Readonly<Record<string, string[]>>;
  unlocated: VenueLabels;
  campusSummaries: VenueLabels;
  children: Readonly<Record<string, VenueChild>>;
  eventLocations: Readonly<Record<string, string[]>>;
  courseRooms: {
    fid: string;
    floor: string;
    code: string;
    name: string;
    site: string;
  }[];
  teachingHours: {
    title: string;
    periods: TimeRange[];
    targets: string[];
    detail: string;
    source: string;
  };
  aed: VenueLabels;
}

type RawVenuePlace = Omit<VenuePlace, "evidence" | "hours"> & {
  evidence?: string[][];
  hours?: (Omit<PublishedHours, "periods"> & { periods?: string[][] })[];
};

function textPair(values: string[]): [string, string] {
  if (values.length !== 2)
    throw new Error("Venue links and hours require two values");
  return [values[0], values[1]];
}

const venues: Readonly<Record<string, RawVenuePlace>> = source.places;
const policy: VenuePolicy = {
  ...source,
  places: Object.fromEntries(
    Object.entries(venues).map(([id, { notes, evidence, hours }]) => [
      id,
      {
        ...(notes && { notes }),
        ...(evidence && { evidence: evidence.map(textPair) }),
        ...(hours && {
          hours: hours.map(({ periods, ...row }) => ({
            ...row,
            ...(periods && { periods: periods.map(textPair) }),
          })),
        }),
      },
    ]),
  ),
  teachingHours: {
    ...source.teachingHours,
    periods: source.teachingHours.periods.map(textPair),
  },
};

export default policy;
