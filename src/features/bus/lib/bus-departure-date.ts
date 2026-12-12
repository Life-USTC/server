import { parseDateInput } from "@/lib/time/parse-date-input";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type {
  BusNextDeparture,
  UndatedBusDeparture,
} from "./bus-departure-types";

export function dateBusDeparture(
  departure: UndatedBusDeparture,
  serviceDate: string,
): BusNextDeparture {
  function timestamp(time: string | null) {
    return time
      ? (parseDateInput(`${serviceDate}T${time.padStart(5, "0")}`)?.getTime() ??
          null)
      : null;
  }
  const departureAtMs = timestamp(departure.departureTime);
  const arrivalAtMs = timestamp(departure.arrivalTime);
  return {
    ...departure,
    serviceDate,
    departureAtMs,
    arrivalAtMs:
      arrivalAtMs !== null &&
      departureAtMs !== null &&
      arrivalAtMs < departureAtMs
        ? shanghaiDayjs(arrivalAtMs).add(1, "day").valueOf()
        : arrivalAtMs,
  };
}
