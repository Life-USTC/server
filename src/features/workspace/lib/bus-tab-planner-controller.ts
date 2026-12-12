import {
  getDefaultBusSelection,
  resolveClientBusDayType,
} from "@/features/bus/lib/bus-client";
import type { BusPreferenceSaveState } from "./bus-preferences";
import { createBusPlannerPreferenceSave } from "./bus-tab-preference-save";
import type { WorkspaceBusCopy, WorkspaceBusData } from "./bus-tab-types";

export type BusDayType = "weekday" | "saturday" | "sunday";

function busReferenceNow(bus: WorkspaceBusData) {
  const fetchedAt = new Date(bus.fetchedAt);
  return Number.isNaN(fetchedAt.getTime()) ? new Date(0) : fetchedAt;
}

type BusTabPlannerControllerInput = {
  getBus: () => WorkspaceBusData | null;
  getBusCopy: () => WorkspaceBusCopy;
  getBusDayType: () => BusDayType;
  getBusEndCampusId: () => number | null;
  getBusPreferenceSaveRun: () => number;
  getBusPreferenceSaveTimer: () => ReturnType<typeof setTimeout> | null;
  getBusShowDepartedTrips: () => boolean;
  getBusStartCampusId: () => number | null;
  getSavePreferences: () => boolean;
  getFixedClock?: () => boolean;
  setBusDayType: (value: BusDayType) => void;
  setBusEndCampusId: (value: number | null) => void;
  setBusNow: (value: Date) => void;
  setBusPlannerReady: (value: boolean) => void;
  setBusPreferenceSaveError: (value: string) => void;
  setBusPreferenceSaveRun: (value: number) => void;
  setBusPreferenceSaveState: (value: BusPreferenceSaveState) => void;
  setBusPreferenceSaveTimer: (
    value: ReturnType<typeof setTimeout> | null,
  ) => void;
  setBusShowDepartedTrips: (value: boolean) => void;
  setBusStartCampusId: (value: number | null) => void;
};

export function createBusTabPlannerController(
  input: BusTabPlannerControllerInput,
) {
  const { scheduleBusPlannerPreferenceSave } =
    createBusPlannerPreferenceSave(input);

  function initializeBusPlanner() {
    const bus = input.getBus();
    if (!bus) return;
    const referenceNow = input.getFixedClock?.()
      ? busReferenceNow(bus)
      : new Date();
    const selection = getDefaultBusSelection(bus, bus.preferences);
    input.setBusDayType(resolveClientBusDayType(referenceNow));
    input.setBusStartCampusId(selection.startCampusId);
    input.setBusEndCampusId(selection.endCampusId);
    input.setBusShowDepartedTrips(bus.preferences?.showDepartedTrips ?? false);
    input.setBusNow(referenceNow);
  }

  function selectBusStart(campusId: number) {
    if (input.getBusEndCampusId() === campusId) {
      input.setBusEndCampusId(input.getBusStartCampusId());
    }
    input.setBusStartCampusId(campusId);
    scheduleBusPlannerPreferenceSave();
  }

  function selectBusEnd(campusId: number) {
    if (input.getBusStartCampusId() === campusId) {
      input.setBusStartCampusId(input.getBusEndCampusId());
    }
    input.setBusEndCampusId(campusId);
    scheduleBusPlannerPreferenceSave();
  }

  function reverseBusStops() {
    const nextStart = input.getBusEndCampusId();
    input.setBusEndCampusId(input.getBusStartCampusId());
    input.setBusStartCampusId(nextStart);
    scheduleBusPlannerPreferenceSave();
  }

  function setBusDayType(dayType: BusDayType) {
    input.setBusDayType(dayType);
  }

  function toggleBusDepartedTrips() {
    input.setBusShowDepartedTrips(!input.getBusShowDepartedTrips());
    scheduleBusPlannerPreferenceSave();
  }

  function applyBusFilters(selection: {
    startCampusId: number | null;
    endCampusId: number | null;
    dayType: BusDayType;
    showDepartedTrips: boolean;
  }) {
    input.setBusStartCampusId(selection.startCampusId);
    input.setBusEndCampusId(selection.endCampusId);
    input.setBusDayType(selection.dayType);
    input.setBusShowDepartedTrips(selection.showDepartedTrips);
    scheduleBusPlannerPreferenceSave();
  }

  function mount() {
    initializeBusPlanner();
    if (input.getFixedClock?.()) {
      input.setBusPlannerReady(true);
      return () => {
        const timer = input.getBusPreferenceSaveTimer();
        if (timer) clearTimeout(timer);
      };
    }
    const liveNow = new Date();
    input.setBusDayType(resolveClientBusDayType(liveNow));
    input.setBusNow(liveNow);
    input.setBusPlannerReady(true);
    const interval = window.setInterval(() => {
      input.setBusNow(new Date());
    }, 60_000);

    return () => {
      window.clearInterval(interval);
      const timer = input.getBusPreferenceSaveTimer();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }

  return {
    applyBusFilters,
    initializeBusPlanner,
    mount,
    reverseBusStops,
    selectBusEnd,
    selectBusStart,
    setBusDayType,
    toggleBusDepartedTrips,
  };
}
