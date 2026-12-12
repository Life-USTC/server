export const CATALOG_LINK_DIRECTORY = {
  teaching: {
    jw: "clipboard-list",
    "course-platform": "monitor-play",
    blackboard: "book-open",
    "catalog-query": "search",
    "education-office": "landmark",
    "teaching-evaluation": "clipboard-check",
    "ta-management": "users",
    "faculty-homepages": "id-card",
    "undergraduate-school": "graduation-cap",
    "study-guidance": "compass",
    "transcript-verify": "file-check",
    "learning-resources": "book-open",
    "language-activity-booking": "languages",
    icourse: "messages-square",
    "physics-lab-1": "flask-conical",
    "physics-lab-2": "flask-conical",
    "physics-lab-3": "flask-conical",
    "dawu-tools": "flask-conical",
  },
  studySpaces: {
    library: "library",
    "library-catalog": "search",
    "study-space-booking": "calendar-days",
    "west-study-room-booking": "calendar-days",
    "gaoxin-study-room-booking": "calendar-days",
    "cmet-room-booking": "calendar-days",
    "classroom-availability": "search",
    "classroom-2": "school",
    "classroom-3": "school",
    "classroom-5": "school",
  },
  campusServices: {
    "campus-portal": "layout-dashboard",
    "student-services": "clipboard-list",
    "visitor-entry": "door-open",
    "student-travel-registration": "calendar-check",
    ecard: "id-card",
    "campus-payments": "wallet",
    "electronic-signature": "signature",
    "meeting-services": "calendar-days",
  },
  campusLife: {
    "campus-map": "map",
    "student-housing": "building-2",
    hospital: "hospital",
    repair: "wrench",
    "equipment-repair": "wrench",
    "print-service": "printer",
    "sports-venue-booking": "trophy",
    "second-classroom": "calendar-check",
    "union-ticketing": "ticket",
  },
  graduate: {
    "grad-service-platform": "layout-dashboard",
    "epc-platform": "book-open",
    gradschool: "graduation-cap",
    "graduate-admissions": "clipboard-list",
  },
  admissions: {
    "admissions-office": "landmark",
    welcome: "compass",
    "admission-rain": "file-text",
    "vista-global-learning": "globe",
    flyer: "graduation-cap",
    "career-services": "briefcase",
  },
  digital: {
    mail: "mail",
    network: "network",
    "campus-network-self-service": "network",
    "network-center": "network",
    "web-vpn": "shield-check",
    "cloud-drive": "cloud",
    "licensed-software": "code-xml",
    "staff-homepage": "globe",
    "personal-homepage": "globe",
    mirrors: "server",
    "scc-gitlab": "git-branch",
    "lug-gitlab": "git-branch",
    "ustc-latex": "file-text",
    vlab: "flask-conical",
    "llm-platform": "bot",
    "hpc-center": "server",
  },
  community: {
    official: "globe",
    "ustc-news": "newspaper",
    bbs: "messages-square",
    "ot-club": "users",
    "n7-teahouse": "messages-square",
    nan7: "store",
    "confession-wall": "heart",
    "qq-proof": "shield-check",
    rec: "monitor-play",
  },
  external: {
    zhihu: "messages-square",
    bilibili: "monitor-play",
    weibo: "messages-square",
  },
} as const;

type Directory = typeof CATALOG_LINK_DIRECTORY;
export type CatalogLinkDirectoryGroup = keyof Directory;
export type CatalogLinkDirectoryIcon =
  | {
      [Group in CatalogLinkDirectoryGroup]: Directory[Group][keyof Directory[Group]];
    }[CatalogLinkDirectoryGroup]
  | "link";

export const CATALOG_LINK_DIRECTORY_ORDER = Object.keys(
  CATALOG_LINK_DIRECTORY,
) as CatalogLinkDirectoryGroup[];

const iconsBySlug = new Map<string, CatalogLinkDirectoryIcon>(
  Object.values(CATALOG_LINK_DIRECTORY).flatMap((links) =>
    Object.entries(links),
  ),
);

export function getCatalogLinkDirectoryIcon(
  slug: string,
): CatalogLinkDirectoryIcon {
  return iconsBySlug.get(slug) ?? "link";
}
