import { buildApplicableBusRoutes } from "@/features/bus/lib/bus-client";
import type { BusPreferenceSaveState } from "@/features/workspace/lib/bus";
import {
  type BusDayType,
  createBusTabPlannerController,
} from "@/features/workspace/lib/bus-tab-planner-controller";
import type {
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";

export function createBusTabState({
  getBus,
  getBusCopy,
  getSavePreferences,
  getFixedClock = () => false,
  invalidate,
}: {
  getBus: () => WorkspaceBusData | null;
  getBusCopy: () => WorkspaceBusCopy;
  getSavePreferences: () => boolean;
  getFixedClock?: () => boolean;
  invalidate: () => void;
}) {
  const values = {
    busDayType: "weekday" as BusDayType,
    busEndCampusId: null as number | null,
    busNow: new Date(0),
    busPlannerReady: false,
    busPreferenceSaveError: "",
    busPreferenceSaveRun: 0,
    busPreferenceSaveState: "idle" as BusPreferenceSaveState,
    busPreferenceSaveTimer: null as ReturnType<typeof setTimeout> | null,
    busShowDepartedTrips: false,
    busStartCampusId: null as number | null,
  };

  const planner = createBusTabPlannerController({
    getBus,
    getBusCopy,
    getBusDayType: () => values.busDayType,
    getBusEndCampusId: () => values.busEndCampusId,
    getBusPreferenceSaveRun: () => values.busPreferenceSaveRun,
    getBusPreferenceSaveTimer: () => values.busPreferenceSaveTimer,
    getBusShowDepartedTrips: () => values.busShowDepartedTrips,
    getBusStartCampusId: () => values.busStartCampusId,
    getSavePreferences,
    getFixedClock,
    setBusDayType: (value) => {
      values.busDayType = value;
      invalidate();
    },
    setBusEndCampusId: (value) => {
      values.busEndCampusId = value;
      invalidate();
    },
    setBusNow: (value) => {
      values.busNow = value;
      invalidate();
    },
    setBusPlannerReady: (value) => {
      values.busPlannerReady = value;
      invalidate();
    },
    setBusPreferenceSaveError: (value) => {
      values.busPreferenceSaveError = value;
      invalidate();
    },
    setBusPreferenceSaveRun: (value) => {
      values.busPreferenceSaveRun = value;
      invalidate();
    },
    setBusPreferenceSaveState: (value) => {
      values.busPreferenceSaveState = value;
      invalidate();
    },
    setBusPreferenceSaveTimer: (value) => {
      values.busPreferenceSaveTimer = value;
      invalidate();
    },
    setBusShowDepartedTrips: (value) => {
      values.busShowDepartedTrips = value;
      invalidate();
    },
    setBusStartCampusId: (value) => {
      values.busStartCampusId = value;
      invalidate();
    },
  });

  return {
    actions: planner,
    applicableRoutes: () => {
      const bus = getBus();
      if (!bus) return [];
      return buildApplicableBusRoutes({
        data: bus,
        dayType: values.busDayType,
        originCampusId: values.busStartCampusId,
        destinationCampusId: values.busEndCampusId,
        showDepartedTrips: values.busShowDepartedTrips,
        now: values.busNow,
      });
    },
    initializeWhenNeeded: () => {
      if (
        getBus() &&
        values.busStartCampusId == null &&
        values.busEndCampusId == null
      ) {
        planner.initializeBusPlanner();
      }
    },
    values,
  };
}
