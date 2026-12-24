import assert from "node:assert/strict";
import { test } from "node:test";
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

  assert.deepEqual(at(6 * 60 + 55), { activeTrips: [], minutesUntilChange: 5 });
  // Another trip will enter the departure window before the first one leaves.
  assert.equal(at(7 * 60).minutesUntilChange, 40);
  assert.equal(at(7 * 60 + 55).minutesUntilChange, 5);
  assert.deepEqual(
    at(8 * 60).activeTrips.map((trip) => trip.status),
    ["en-route", "departing-soon"],
  );
  assert.equal(at(8 * 60 + 10).minutesUntilChange, 1);
  assert.equal(at(8 * 60 + 20).minutesUntilChange, 1);
  assert.equal(at(8 * 60 + 21).minutesUntilChange, 19);
  assert.deepEqual(at(23 * 60 + 58), {
    activeTrips: [],
    minutesUntilChange: 2,
  });
});
