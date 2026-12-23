import schedule from "./services.js";
export const mealServices = schedule.meals;
export const mealTargets = [
  ...new Set(
    mealServices.flatMap((s) => [s.place, s.building]).filter(Boolean),
  ),
];
export const mealSeason = (d) => schedule.calendar[d]?.meal || null;
export const mealStatus = (service, d) =>
  schedule.records[service.days[d]] || {
    title: service.title,
    state: "供餐时间未公布",
    kind: "muted",
  };
export function mealsAt(id, date) {
  if (!mealSeason(date)) return [];
  return mealServices
    .filter((s) => s.place === id || s.building === id)
    .map((s) => mealStatus(s, date));
}
