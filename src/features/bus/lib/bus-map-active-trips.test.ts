import { expect, test } from "bun:test";
import { buildBusMapActiveTrips } from "./bus-map-active-trips";

test("the map only needs new service facts at vehicle changes or the next day", () => {
  const at = (nowMinutes: number) =>
    buildBusMapActiveTrips({
      nowMinutes,
      todayType: "weekday",
      trips: [
        {
          dayType: "weekday",
          id: 1,
          routeId: 1,
          stopTimes: ["08:00", "08:20"],
        },
        {
          dayType: "weekday",
          id: 2,
          routeId: 2,
          stopTimes: ["08:40", "09:00"],
        },
        { dayType: "sunday", id: 3, routeId: 1, stopTimes: ["06:50", "07:10"] },
      ],
    });

  expect(at(6 * 60 + 55)).toEqual({ activeTrips: [], minutesUntilChange: 5 });
  // Another trip will enter the departure window before the first one leaves.
  expect(at(7 * 60).minutesUntilChange).toBe(40);
  expect(at(7 * 60 + 55).minutesUntilChange).toBe(5);
  expect(at(8 * 60).activeTrips.map((trip) => trip.status)).toEqual([
    "en-route",
    "departing-soon",
  ]);
  expect(at(8 * 60 + 10).minutesUntilChange).toBe(1);
  expect(at(8 * 60 + 20).minutesUntilChange).toBe(1);
  expect(at(8 * 60 + 21).minutesUntilChange).toBe(19);
  expect(at(23 * 60 + 58)).toEqual({ activeTrips: [], minutesUntilChange: 2 });
});
