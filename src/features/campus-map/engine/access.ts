import { t } from "./language";

const source = (zh: string, en: string, url: string) => ({
  label: t(zh, en),
  url,
});
const catalog = source(
  "教务处教学楼示意图",
  "USTC classroom plans",
  "https://www.teach.ustc.edu.cn/service/svc-resource/12388.html",
);
const teachingGuide = source(
  "教务处自助打印指南",
  "USTC self-service printing guide",
  "https://www.teach.ustc.edu.cn/service/svc-student/13824.html",
);
const exams = source(
  "教务处口试路线（2018 年）",
  "USTC exam directions (2018)",
  "https://www.teach.ustc.edu.cn/notice/notice-exam/7617.html",
);
const optics =
  "https://meeting.cncos.org.cn/cosconf2019/doc/2019%E5%B9%B4%E5%AD%A6%E6%9C%AF%E5%A4%A7%E4%BC%9A%E4%BC%9A%E8%AE%AE%E6%97%A5%E7%A8%8B.pdf";
const fifthAccess = source(
  "中国光学学会五教导览（2019 年）",
  "Optical Society venue maps (2019)",
  optics + "#page=12",
);
const fifthUpper = source(
  "中国光学学会五教高层导览（2019 年）",
  "Optical Society upper-floor maps (2019)",
  optics + "#page=13",
);
const property =
  "https://qccdata.qichacha.com/tenderV2Attach/a4bace626740253e399a326c1ef871cc.pdf";
const propertySource = (page: number) =>
  source(
    "高新园区物业招标文件（2024 年）",
    "Gaoxin property tender (2024)",
    property + "#page=" + page,
  );
const high35 = propertySource(35);
const high36 = propertySource(36);
const high37 = propertySource(37);
const libraryLifts = t(
  "物业文件将图书教育中心各区及相关车库合计列为 12 部电梯，未分到各层。",
  "The tender lists 12 lifts across the Library and Education Center complex, including the associated garage. Floor-by-floor locations are unavailable.",
);
export function floorAccess(id: string, level: string | number) {
  const notes: string[] = [];
  const sources = [catalog];
  const floor = Number(level);
  switch (id) {
    case "w265575551":
      if (floor === 1) {
        notes.push(
          t(
            "南侧中央门廊的入口有室外台阶，位置参照校方照片。",
            "A university photo shows outdoor steps at the entrance in the center of the south portico.",
          ),
        );
        sources.push(
          source(
            "大学物理实验教学资料",
            "University physics teaching guide",
            "https://jxzy.ustc.edu.cn/video/file/notice/uncertainty.pdf#page=24",
          ),
        );
      }
      break;
    case "w271958257":
      if (floor === 1) {
        notes.push(
          t(
            "楼内西门厅设有自助打印点。",
            "Self-service printing is listed in the west entrance hall.",
          ),
        );
        sources.push(
          source(
            "教务处自助打印指南（2026 年）",
            "USTC self-service printing guide (2026)",
            "https://www.teach.ustc.edu.cn/service/svc-student/20496.html",
          ),
        );
      } else if (floor === 2) {
        notes.push(
          t(
            "教务示意图标有 2201 考务办公室和紧邻的教师休息室。",
            "The classroom plan identifies the exam office in 2201 and the faculty lounge beside it.",
          ),
        );
      } else if (floor === 6 || floor === 8) {
        notes.push(
          t(
            "2018 年口试通知记录了由 6 层东侧 2621 候考区前往 8 层考场的楼梯。图上暂缺楼梯的具体位置。",
            "An exam notice from 2018 describes stairs from the waiting area by 2621 on the east side of level 6 to the exam rooms on level 8. The stair location is unconfirmed.",
          ),
        );
        sources.push(exams);
      } else if (floor === 7) {
        notes.push(
          t(
            "教务示意图在本层标有现代教育技术中心。",
            "The classroom plan shows the Center for Modern Education Technology on this level.",
          ),
        );
      }
      break;
    case "w265575547":
      notes.push(
        t(
          "楼梯与电梯位置按 2019 年会议导览估绘。",
          "Stair and lift markers are approximate and follow the 2019 venue maps.",
        ),
        t(
          "同一导览在各层的西端及北侧电梯附近标有洗手间和饮水点。",
          "The same guide shows restrooms and drinking water at the west end and near the lift on the north side of each floor.",
        ),
      );
      sources.push(floor <= 2 ? fifthAccess : fifthUpper);
      if (floor === 1)
        notes.push(
          t(
            "导览图在首层标有三处入口。",
            "The venue map shows three entrances on level 1.",
          ),
        );
      if (floor === 2)
        notes.push(
          t(
            "教务示意图在 5207 旁标有教师休息室。此处楼梯位置待核实。",
            "The classroom plan shows a faculty lounge beside 5207. A stair shown in this area on the venue map is unconfirmed.",
          ),
        );
      break;
    case "w260224955":
      if (floor === 1) {
        notes.push(
          t(
            "校方路线图将入口指向南侧广场。A 楼首层大厅设有自助打印点，B 楼首层外厅设有网络服务窗口。",
            "A university route map shows access from the south plaza. The university lists self-service printing in the A-wing ground-floor lobby and a network service desk in the B-wing outer lobby.",
          ),
          t(
            "教务示意图在 3A101 附近标有考务办，在 3A104 与 3A105 之间标有教师休息室。",
            "The classroom plan marks the exam office near 3A101 and the faculty lounge between 3A104 and 3A105.",
          ),
        );
        sources.push(
          source(
            "校方三教到达路线图",
            "USTC route map to Teaching Building 3",
            "https://yz1.ustc.edu.cn/userfiles/image/20211216/20211216171947_49344.png",
          ),
          teachingGuide,
          source(
            "网络服务窗口位置",
            "USTC network service desk",
            "https://ustcnet.ustc.edu.cn/2015/0126/c33475a591830/page.htm",
          ),
        );
      } else if (floor === 4 || floor === 5) {
        notes.push(
          t(
            "2018 年口试通知记录了由 4 层西侧候考区前往 5 层考场的楼梯。图上暂缺楼梯的具体位置。",
            "An exam notice from 2018 describes stairs from a waiting area on the west side of level 4 to the exam rooms on level 5. The stair location is unconfirmed.",
          ),
        );
        sources.push(exams);
      }
      break;
    case "w260224953":
      if (floor === 1) {
        notes.push(
          t(
            "北侧入口位置参考 OpenStreetMap 建筑边界上的入口标注，开放和无障碍信息待核实。",
            "The north entrance follows an OpenStreetMap marker on the building perimeter. Opening hours and step-free access are unconfirmed.",
          ),
        );
        sources.push(
          source(
            "OpenStreetMap 入口节点",
            "OpenStreetMap entrance",
            "https://www.openstreetmap.org/node/4157496616",
          ),
        );
      }
      break;
    case "w1435377501":
      notes.push(
        t("A 区设北门和东门。", "Block A has north and east entrances."),
        libraryLifts,
      );
      sources.push(high35);
      break;
    case "w1435377503":
      notes.push(
        t("B 区设南门和西门。", "Block B has south and west entrances."),
        libraryLifts,
      );
      if (floor === 1) {
        notes.push(
          t(
            "首层大厅设有自助打印点，教务示意图在 GT-B111 附近标有教师休息室。",
            "The ground-floor lobby has self-service printing. The classroom plan shows a faculty lounge near GT-B111.",
          ),
        );
        sources.push(teachingGuide);
      }
      if (floor === 2)
        notes.push(
          t(
            "教务示意图在 GT-B211 附近标有教师休息室。",
            "The classroom plan shows a faculty lounge near GT-B211.",
          ),
        );
      sources.push(high35);
      break;
    case "w1435377502":
      notes.push(
        t("C 区设北门。", "Block C has a north entrance."),
        libraryLifts,
      );
      sources.push(high35);
      break;
    case "w1435370291":
      notes.push(
        t(
          "物业文件列有南门、西侧门和两部电梯。西侧门的开放条件以现场为准。",
          "The tender lists a south entrance, a west side door and two lifts. Check on-site signs for access through the side door.",
        ),
      );
      sources.push(high35);
      break;
    case "w1435377495":
      notes.push(
        t(
          "物业文件列有首层中央大厅南侧、西侧及庭院西侧入口，整栋楼共 6 部电梯。B 区和 C 区之间的便道通向西侧入口。",
          "The tender lists south and west entrances to the ground-floor central lobby, an entrance on the west side of the courtyard, and six lifts across Building 2. The lane between blocks B and C leads to the west entrance.",
        ),
      );
      sources.push(
        high36,
        source(
          "校方 2 号学科楼西侧入口公告",
          "USTC notice on the Building 2 west entrance",
          "https://www.ustc.edu.cn/info/1364/24263.htm",
        ),
      );
      break;
    case "w1435377493":
      notes.push(
        t(
          "物业文件列有首层大厅东北角、南侧和西侧入口，整栋楼共 6 部电梯。",
          "The tender lists northeast, south and west entrances to the ground-floor lobby and six lifts across Building 3.",
        ),
      );
      sources.push(high36);
      break;
    case "w1435377499":
      notes.push(
        t(
          "物业文件列有首层东主门厅，信智楼共 8 部电梯。10 层电梯的具体位置待核实。",
          "The tender names the main east entrance hall on level 1 and lists eight lifts across the Xinzhi complex. Lift locations on level 10 are unconfirmed.",
        ),
      );
      sources.push(high37);
      break;
    case "w865992830":
      notes.push(
        t(
          "体育馆首层东、西、南、北侧的入口位置参照校方 2021 年报到导览图。",
          "The east, west, south and north ground-floor entrances follow the university’s 2021 registration plan.",
        ),
      );
      sources.push(
        source(
          "校方体育馆报到导览（2021 年）",
          "USTC sports hall registration plan (2021)",
          "https://welcome.ustc.edu.cn/web/news/142",
        ),
      );
      break;
    case "w1135310333":
      if (floor === 3) {
        notes.push(
          t(
            "三层展厅导览标出椭圆展厅入口，经主展厅相连，出口在圆形展厅。可在原图内查看动线。",
            "On level 3, the gallery plan shows an entrance in the oval gallery, a connection through the main gallery and an exit in the round gallery.",
          ),
        );
        sources.push(
          source(
            "艺术教学中心展厅导览",
            "USTC art gallery plan",
            "https://arts.ustc.edu.cn/2025/1118/c31153a709433/page.htm",
          ),
        );
      } else if (floor === 4) {
        notes.push(
          t(
            "艺术教学中心介绍列有本层的舞蹈、音乐及钢琴教室和多功能厅。",
            "The Art Teaching Center lists dance, music and piano classrooms and a multipurpose hall on this level.",
          ),
        );
        sources.push(
          source(
            "艺术教学中心楼层介绍",
            "USTC Art Teaching Center floor guide",
            "https://arts.ustc.edu.cn/2022/0926/c31152a571219/page.htm",
          ),
        );
      }
      break;
  }
  return { notes, sources };
}
