import Bell from "@lucide/svelte/icons/bell";
import BookOpen from "@lucide/svelte/icons/book-open";
import BusFront from "@lucide/svelte/icons/bus-front";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ClipboardCheck from "@lucide/svelte/icons/clipboard-check";
import ClipboardList from "@lucide/svelte/icons/clipboard-list";
import GraduationCap from "@lucide/svelte/icons/graduation-cap";
import Link from "@lucide/svelte/icons/link";
import ListTodo from "@lucide/svelte/icons/list-todo";
import MapPinned from "@lucide/svelte/icons/map-pinned";
import Newspaper from "@lucide/svelte/icons/newspaper";
import Ticket from "@lucide/svelte/icons/ticket";
import UserRound from "@lucide/svelte/icons/user-round";
import Users from "@lucide/svelte/icons/users";

/** Use these symbols for model identities in titles, links and destinations. */
export const modelIcons = {
  activity: Ticket,
  bus: BusFront,
  calendar: CalendarDays,
  course: BookOpen,
  exam: ClipboardCheck,
  homework: ClipboardList,
  link: Link,
  news: Newspaper,
  notification: Bell,
  organizer: Users,
  room: MapPinned,
  section: GraduationCap,
  teacher: UserRound,
  todo: ListTodo,
} as const;

export type ModelIconName = keyof typeof modelIcons;
