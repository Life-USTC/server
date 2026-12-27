import { english } from "./language";
import { englishName } from "./names";
import schedule, { type AvailabilityRow, type MealService } from "./services";

const mealNames: Record<string, string> = {
  东区学生食堂: "East Campus Student Dining Hall",
  东苑餐厅: "Dongyuan Dining Hall",
  沁园春餐厅: "Qinyuanchun Dining Hall",
  东苑风味餐厅: "Dongyuan Specialty Dining Hall",
  蜗壳时光茶餐厅: "Woke Shiguang Café",
  东区教工餐厅: "East Campus Staff Dining Hall",
  美食广场: "Food Court",
  星座餐厅: "Xingzuo Dining Hall",
  桃李苑餐厅: "Taoliyuan Dining Hall",
  夜餐部: "Late-night Dining",
  西区学生食堂: "West Campus Student Dining Hall",
  金桔园餐厅: "Jinjuyuan Dining Hall",
  正阳楼餐厅: "Zhengyanglou Dining Hall",
  西三餐厅: "West Dining Hall 3",
  芳华餐厅: "Fanghua Dining Hall",
  西苑餐厅: "Xiyuan Dining Hall",
  西区教工餐厅: "West Campus Staff Dining Hall",
  南区学生食堂一楼: "South Campus Student Dining Hall, 1F",
  南区学生食堂二楼: "South Campus Student Dining Hall, 2F",
  "高新学生食堂 A 区一楼": "Gaoxin Student Dining Hall A, 1F",
  "高新学生食堂 A 区二楼": "Gaoxin Student Dining Hall A, 2F",
  "高新学生食堂 B 区": "Gaoxin Student Dining Hall B",
};

const mealStates: Record<string, string> = {
  中餐恢复: "Service resumes at lunch",
  停伙安排: "Meal service suspended",
  恢复待定: "Reopening date pending",
  按通知恢复: "Resumes per notice",
  按通知营业: "Open per notice",
  改造停业: "Closed for renovation",
  早餐恢复: "Service resumes at breakfast",
  时间待核实: "Hours unconfirmed",
  晚餐后停伙: "Closes after dinner",
  晚餐恢复: "Service resumes at dinner",
  供餐时间未公布: "Serving hours unpublished",
};

const mealDetails: Record<string, string> = {
  "10 月 7 日中餐恢复，未公布精确时刻。":
    "Service resumes at lunch on October 7. Exact hours are unpublished.",
  "10 月 7 日晚餐恢复，未公布精确时刻。":
    "Service resumes at dinner on October 7. Exact hours are unpublished.",
  "7 月 31 日晚餐后停伙。通知未列恢复日期，请核对后续安排。":
    "Service stops after dinner on July 31. Check later notices for a reopening date.",
  "8 月 1 日晚餐后维修，8 月 21 日早餐恢复。":
    "Closes for maintenance after dinner on August 1 and reopens for breakfast on August 21.",
  "8 月 16 日中餐恢复，未公布精确时刻。":
    "Service resumes at lunch on August 16. Exact hours are unpublished.",
  "8 月 16 日中餐起恢复，未列各餐次的具体时刻。":
    "Service resumes from lunch on August 16. Hours for individual meals are unpublished.",
  "8 月 20 日中餐恢复，未公布精确时刻。":
    "Service resumes at lunch on August 20. Exact hours are unpublished.",
  "8 月 20 日中餐起恢复，未列各餐次的具体时刻。":
    "Service resumes from lunch on August 20. Hours for individual meals are unpublished.",
  "8 月 21 日早餐恢复，未公布精确时刻。":
    "Service resumes at breakfast on August 21. Exact hours are unpublished.",
  "8 月 21 日早餐起恢复，未列各餐次的具体时刻。":
    "Service resumes from breakfast on August 21. Hours for individual meals are unpublished.",
  "8 月 30 日中餐恢复，未公布精确时刻。":
    "Service resumes at lunch on August 30. Exact hours are unpublished.",
  "仅指本项服务。档口与具体开餐时刻另查现场公告。":
    "Applies to this meal service. Check notices at the dining hall for individual counters and serving times.",
  "供餐根据就餐人数动态调整，具体时刻未列。":
    "Service depends on demand. Exact hours are unpublished.",
  "已过恢复日，常规时间另查。":
    "The scheduled reopening has passed. Check current notices for regular hours.",
  "暑期结束，当天常规服务请查新通知。":
    "The summer schedule has ended. Check current notices for regular hours.",
  "通知发布时后堂改造，未列恢复日期。":
    "The notice reports kitchen renovations with no reopening date.",
};

export function englishMealTitle(title: string) {
  return Object.hasOwn(mealNames, title)
    ? mealNames[title]
    : englishName(title);
}

export function localizeMeal(row: AvailabilityRow): AvailabilityRow {
  if (!english) return row;
  return {
    ...row,
    title: englishMealTitle(row.title),
    state: Object.hasOwn(mealStates, row.state)
      ? mealStates[row.state]
      : row.state,
    detail:
      row.detail !== undefined && Object.hasOwn(mealDetails, row.detail)
        ? mealDetails[row.detail]
        : row.detail,
  };
}

export const mealServices = schedule.meals;
export const mealTargets = [
  ...new Set(
    mealServices
      .flatMap((s) => [s.place, s.building])
      .filter((id): id is string => !!id),
  ),
];
export const mealSeason = (d: string) => schedule.calendar[d]?.meal || null;
export function mealStatus(service: MealService, d: string): AvailabilityRow {
  const row = schedule.records[service.days[d]];
  if (row && !Array.isArray(row)) return row;
  return {
    title: service.title,
    state: "供餐时间未公布",
    kind: "muted",
  };
}
export function mealsAt(id: string, date: string): AvailabilityRow[] {
  if (!mealSeason(date)) return [];
  return mealServices
    .filter((s) => s.place === id || s.building === id)
    .map((s) => localizeMeal(mealStatus(s, date)));
}
