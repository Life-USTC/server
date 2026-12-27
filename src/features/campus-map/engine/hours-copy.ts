import { englishName } from "./names";

const titles: Record<string, string> = {
  "102 焊接实验室": "102 Welding Lab",
  "105 加工实验室": "105 Machining Lab",
  "107 自助 3D 打印": "107 Self-service 3D Printing",
  "110 教学空间、112 研讨室": "110 Teaching Space and 112 Seminar Room",
  "一楼、三楼自习室": "Study Rooms, 1F and 3F",
  一楼中文报刊阅览室: "Chinese Newspapers and Periodicals, 1F",
  一楼服务台: "Service Desk, 1F",
  一楼自习室: "Study Room, 1F",
  一至三楼研讨室: "Seminar Rooms, 1F–3F",
  三楼自习室: "Study Room, 3F",
  九楼综合书库: "General Collection, 9F",
  二楼服务台: "Service Desk, 2F",
  二楼至四楼阅览与借阅: "Reading and Lending, 2F–4F",
  二至三楼自习室: "Study Rooms, 2F–3F",
  "五楼东、西自习室": "East and West Study Rooms, 5F",
  五楼东自习室: "East Study Room, 5F",
  五至六楼学生研讨室: "Student Seminar Rooms, 5F–6F",
  人事证明自助打印: "Self-service Employment Certificate Printing",
  "健身、篮球、舞蹈": "Fitness, Basketball and Dance",
  元旦假期: "New Year Holiday",
  六楼科技查新与咨询: "Technology Literature Search and Consultation, 6F",
  十二楼西文书库: "Western-language Collection, 12F",
  博物馆展厅: "Museum Galleries",
  参观时间: "Visiting hours",
  "四楼 VR 语言学习中心": "VR Language Learning Center, 4F",
  四楼寰宇光影空间: "Film and Media Room, 4F",
  四楼语言学习与国际交流中心:
    "Language Learning and International Exchange Center, 4F",
  四楼音乐视听空间: "Music Listening Room, 4F",
  柜面服务: "Service Desk",
  校史馆参观: "University History Museum Visits",
  法定节日: "Public Holidays",
  滑冰场: "Ice Rink",
  网络信息中心柜面: "IT Service Desk",
  "羽毛球场、乒乓球 1 室": "Badminton Courts and Table Tennis Room 1",
  西区柜面: "West Campus Service Desk",
  西区网络柜台: "West Campus IT Help Desk",
  西区运动场: "West Campus Sports Field",
  西区门诊: "West Campus Clinic",
  进出规则: "Access rules",
  黄山路北门: "Huangshan Road North Gate",
  供餐参考: "Meal hours for reference",
  历史参考: "Previous hours",
  周六参考: "Saturday hours for reference",
  "园区参考 · 2025": "Campus hours (2025 reference)",
  场馆预约: "Sports venue reservations",
  "指南参考 · 2025": "Hours from the 2025 guide",
  校车站: "Shuttle stop",
  档案馆: "University Archives",
  游泳预约: "Swimming reservations",
  空间开放参考: "Venue hours for reference",
  营业参考: "Business hours for reference",
  试行参考: "Trial hours for reference",
  连廊: "Connecting walkway",
  "门诊 · 2024 年参考": "Clinic hours (2024 reference)",
  作息参考: "Building hours for reference",
  公共教室: "Public classrooms",
  暑期公共教室: "Public classrooms in summer",
};

const states: Record<string, string> = {
  临时管控: "Temporary restrictions",
  假期另查: "Check holiday hours",
  假期待核实: "Holiday hours unconfirmed",
  假期暂停: "Closed for the holiday",
  分入口通行: "Separate entrances by activity",
  场次待核实: "Session times unconfirmed",
  当期时间未核实: "Current hours unconfirmed",
  待核实: "Unconfirmed",
  施工暂停: "Closed for construction",
  服务时间待核实: "Service hours unconfirmed",
  楼宇临时封闭: "Building temporarily closed",
  节假日待核实: "Public holiday hours unconfirmed",
  计划封闭: "Scheduled closure",
  通行时间待核实: "Access hours unconfirmed",
  部分开放: "Partially open",
  预约时段内: "Within booking hours",
  分场地预约: "Reservations by venue",
  "体育馆与食堂 A 区之间的桥下":
    "Under the footbridge between the gym and Canteen A",
  按当日班次乘车: "Board according to the timetable",
  学校正常办公时间: "Regular university office hours",
  周二至周日预约开放: "Reservations available Tuesday through Sunday",
  春节闭馆: "Closed for Lunar New Year",
  二层步行平台: "Second-floor pedestrian deck",
  当日休息: "Closed on this date",
  封闭清场: "Closure and clearance",
  研考封闭: "Closed for graduate entrance exams",
  分区开放: "Selected areas open",
  原则上关闭: "Generally closed",
};

const details: Record<string, string> = {
  按周末安排: "Weekend hours",
  每天: "Daily",
  需另查预约: "Check reservations separately",
  "含英才书苑及社科、科技借阅室":
    "Includes the Yingcai Reading Room and social science and technology collections",
  周一至周五: "Monday to Friday",
  周一至周日: "Every day",
  "周一至周五，节假日另查": "Monday to Friday. Check holiday hours separately.",
  "周一、三、五上午": "Monday, Wednesday and Friday mornings",
  "周一、三、五下午及周末":
    "Monday, Wednesday and Friday afternoons and weekends",
  "周一闭馆，17:00 停止入馆": "Closed Mondays. Last admission at 17:00.",
  "周二、四闭馆，17:00 停止入馆":
    "Closed Tuesdays and Thursdays. Last admission at 17:00.",
  "开放日 17:00 停止入馆": "Last admission at 17:00 on open days",
  "2026 年 4 月公告为试运行安排。请在中国科大体育运动预约管理小程序中查询当日场次。":
    "The April 2026 notice describes a trial schedule. Check daily sessions in the USTC Sports Booking mini program.",
  "健身、篮球走西南门，舞蹈房走东门。须另查预约。":
    "Use the southwest gate for fitness and basketball or the east gate for the dance studio. Check reservations separately.",
  "原通知计划全场施工至 9 月 10 日，实际时间以追加通知为准。":
    "The original notice scheduled construction through September 10. Check later notices for actual dates.",
  "周末和法定节假日不办公，调休安排待核实。":
    "Closed on weekends and public holidays. Adjusted workday hours are unconfirmed.",
  "当前快照未收录节假日门诊安排。": "Holiday clinic hours are unavailable.",
  "恢复通知自 12 月 9 日起适用，不能反推此前时段。":
    "The reopening notice applies from December 9. Earlier hours are unconfirmed.",
  "施工期间部分区域关闭，其他项目另有入口安排。":
    "Some areas are closed during construction. Other activities use separate entrances.",
  "日常时间为 08:00–12:00、14:00–18:00。当前日期的假期安排未收录。":
    "Regular hours are 08:00–12:00 and 14:00–18:00. Holiday hours for this date are unavailable.",
  "有门点或通道记录，人员资格、开放方向和时间尚未核实。":
    "An entrance or passage is recorded. Access eligibility, direction and hours are unconfirmed.",
  "本快照未收录假期开放细则。": "Detailed holiday hours are unavailable.",
  "每日 08:00–22:00": "Daily 08:00–22:00",
  "位于负一层路演厅，设备与门禁均需预约。":
    "In the basement presentation hall. Reserve equipment and building access in advance.",
  "须预约并通过审核，至少 3 人。":
    "Book in advance for at least three people. Approval is required.",
  "首次登录需完成安全答题，按基地要求申请。":
    "Take the safety quiz at first sign-in and apply according to the lab's instructions.",
  "研考期间三教封闭，柜台能否办理业务请先咨询网络信息中心。":
    "Teaching Building 3 closes during graduate entrance exams. Ask Campus IT whether desk services are available.",
  "研考期间请校内师生绕行。":
    "Use an alternate route during graduate entrance exams.",
  "自习室及公共空间开放，西区和高新区另开放研讨室。公告未给出当日具体时刻。":
    "Study rooms and public spaces are open, along with seminar rooms at West and Gaoxin campuses. Daily hours are unpublished.",
  "设在行政服务中心内，仅上班时间可用。":
    "Inside the Administrative Service Center. Available during office hours.",
  "请另查所在大楼的开放时间。": "Check the host building's opening hours.",
  "请查档案文博院最新安排。":
    "Check the latest University Archives and Museum notice.",
  "请查看博物馆公布的节日安排。": "Check the museum's published holiday hours.",
  "公共教学楼常规作息，不代表具体教室空闲。考试、借用及假期另行安排。":
    "These are regular hours for the building. Check classroom availability and separate arrangements for exams, bookings and holidays.",
  "12 月 18 日 16 时起清场，19 至 20 日全天用于研考。":
    "Rooms clear at 16:00 on December 18. Graduate entrance exams run all day on December 19 and 20.",
  "12 月 19 至 20 日全天用于研考。":
    "Reserved for graduate entrance exams throughout December 19 and 20.",
  "A 楼仅开放一层，B 楼公共教室关闭。临时借用须获批。":
    "Only the first floor of Building A is open. Public classrooms in Building B are closed. Temporary bookings require approval.",
  "B 楼只开放一层供自习，二层及其他公共教室关闭。":
    "Only floor 1 of Building B is open for study. Floor 2 and other public classrooms are closed.",
  "仅 A 楼一层供自习，B 楼和 A 楼二层以上关闭。":
    "Only floor 1 of Building A is open for study. Building B and all higher floors of Building A are closed.",
  "仅一层北侧教室用于自习，现有平面标注无法确定南北。":
    "Only the north-side classrooms on floor 1 are open for study. The available plan does not show north.",
  "仅主楼一层供自习，副楼及二层以上关闭。":
    "Only floor 1 of the main building is open for study. The annex and higher floors are closed.",
  "公共教室暂停常规开放，临时借用按教务安排执行。":
    "Regular public classroom hours are suspended. Contact Academic Affairs for temporary bookings.",
  "开放数量按现场需求调整，具体时段未公布。":
    "The number of rooms open depends on demand. Opening hours have not been published.",
};

function translateDetail(detail: string | undefined) {
  if (!detail) return detail;
  return detail
    .trim()
    .split(" · ")
    .map((segment) => {
      if (Object.hasOwn(details, segment)) return details[segment];
      if (Object.hasOwn(states, segment)) return states[segment];
      if (/^[\d:–、]+$/.test(segment)) return segment.replaceAll("、", ", ");
      const suffix = " 开放数量按现场需求调整，具体时段未公布。";
      if (segment.endsWith(suffix)) {
        const base = segment.slice(0, -suffix.length);
        if (Object.hasOwn(details, base))
          return details[base] + " " + details[suffix.trim()];
      }
      return segment;
    })
    .join(" · ");
}

type HoursCopy = { title: string; state: string; detail?: string };
export function englishHours<T extends HoursCopy>(
  row: T,
): Omit<T, keyof HoursCopy> & HoursCopy {
  return {
    ...row,
    title: Object.hasOwn(titles, row.title)
      ? titles[row.title]
      : englishName(row.title),
    state: Object.hasOwn(states, row.state) ? states[row.state] : row.state,
    detail: translateDetail(row.detail),
  };
}
