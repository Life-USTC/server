<script lang="ts" module>
import BookOpen from "@lucide/svelte/icons/book-open";
import Bot from "@lucide/svelte/icons/bot";
import Briefcase from "@lucide/svelte/icons/briefcase";
import Building2 from "@lucide/svelte/icons/building-2";
import CalendarCheck from "@lucide/svelte/icons/calendar-check";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ClipboardCheck from "@lucide/svelte/icons/clipboard-check";
import ClipboardList from "@lucide/svelte/icons/clipboard-list";
import Cloud from "@lucide/svelte/icons/cloud";
import CodeXml from "@lucide/svelte/icons/code-xml";
import Compass from "@lucide/svelte/icons/compass";
import DoorOpen from "@lucide/svelte/icons/door-open";
import FileCheck from "@lucide/svelte/icons/file-check";
import FileText from "@lucide/svelte/icons/file-text";
import FlaskConical from "@lucide/svelte/icons/flask-conical";
import GitBranch from "@lucide/svelte/icons/git-branch";
import Globe from "@lucide/svelte/icons/globe";
import GraduationCap from "@lucide/svelte/icons/graduation-cap";
import Heart from "@lucide/svelte/icons/heart";
import Hospital from "@lucide/svelte/icons/hospital";
import IdCard from "@lucide/svelte/icons/id-card";
import Landmark from "@lucide/svelte/icons/landmark";
import Languages from "@lucide/svelte/icons/languages";
import LayoutDashboard from "@lucide/svelte/icons/layout-dashboard";
import Library from "@lucide/svelte/icons/library";
import Link from "@lucide/svelte/icons/link";
import Mail from "@lucide/svelte/icons/mail";
import MapIcon from "@lucide/svelte/icons/map";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import MonitorPlay from "@lucide/svelte/icons/monitor-play";
import Network from "@lucide/svelte/icons/network";
import Newspaper from "@lucide/svelte/icons/newspaper";
import Printer from "@lucide/svelte/icons/printer";
import School from "@lucide/svelte/icons/school";
import Search from "@lucide/svelte/icons/search";
import Server from "@lucide/svelte/icons/server";
import ShieldCheck from "@lucide/svelte/icons/shield-check";
import Signature from "@lucide/svelte/icons/signature";
import Store from "@lucide/svelte/icons/store";
import Ticket from "@lucide/svelte/icons/ticket";
import Trophy from "@lucide/svelte/icons/trophy";
import Users from "@lucide/svelte/icons/users";
import Wallet from "@lucide/svelte/icons/wallet";
import Wrench from "@lucide/svelte/icons/wrench";
import {
  type CatalogLinkDirectoryIcon,
  getCatalogLinkDirectoryIcon,
} from "@/features/catalog-links/lib/catalog-link-directory";

const icons = {
  "book-open": BookOpen,
  bot: Bot,
  briefcase: Briefcase,
  "building-2": Building2,
  "calendar-check": CalendarCheck,
  "calendar-days": CalendarDays,
  "clipboard-check": ClipboardCheck,
  "clipboard-list": ClipboardList,
  cloud: Cloud,
  "code-xml": CodeXml,
  compass: Compass,
  "door-open": DoorOpen,
  "file-check": FileCheck,
  "file-text": FileText,
  "flask-conical": FlaskConical,
  "git-branch": GitBranch,
  globe: Globe,
  "graduation-cap": GraduationCap,
  heart: Heart,
  hospital: Hospital,
  "id-card": IdCard,
  landmark: Landmark,
  languages: Languages,
  "layout-dashboard": LayoutDashboard,
  library: Library,
  link: Link,
  mail: Mail,
  map: MapIcon,
  "messages-square": MessagesSquare,
  "monitor-play": MonitorPlay,
  network: Network,
  newspaper: Newspaper,
  printer: Printer,
  school: School,
  search: Search,
  server: Server,
  "shield-check": ShieldCheck,
  signature: Signature,
  store: Store,
  ticket: Ticket,
  trophy: Trophy,
  users: Users,
  wallet: Wallet,
  wrench: Wrench,
} satisfies Record<CatalogLinkDirectoryIcon, typeof BookOpen>;
</script>

<script lang="ts">
let { slug, class: className }: { slug: string; class?: string } = $props();
const Icon = $derived(icons[getCatalogLinkDirectoryIcon(slug)]);
</script>

<Icon aria-hidden="true" class={className} />
