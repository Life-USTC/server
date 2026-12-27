import data from "../data/notice.json";
import type { TimePeriod } from "./services";

export type Notice = {
  source: number;
  ids: string[];
  campuses: string[];
  start: string;
  end: string;
  windows?: TimePeriod[];
  label: string;
  tag: string;
  body: string;
  date: string;
  time: string;
  bus?: [from: number, to: number];
  room?: string;
  openEnded?: boolean;
};

export type Exhibit = {
  source: number;
  title: string;
  hall: string;
  start: string;
  end: string | null;
  venue: string;
};

export const notices = data.notices as Notice[];
export const exhibits: Exhibit[] = data.exhibits;
