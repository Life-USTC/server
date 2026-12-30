import { english } from "./language";

type NamePair = readonly [full: string, short: string];
type NameDictionary = Record<string, string | undefined>;

export interface NamedPlace {
  name: string;
  key?: string | null;
  campus?: string | null;
}

type DisplayValue<T> = T extends string ? string : T;

export const englishCampuses: Record<string, NamePair | undefined> = {
  east: ["East Campus", "East"],
  west: ["West Campus", "West"],
  middle: ["Central Campus", "Central"],
  north: ["North Campus", "North"],
  south: ["South Campus", "South"],
  high: ["Gaoxin Campus", "Gaoxin"],
  taihu: ["Taihu Road Campus", "Taihu Rd."],
  iat: ["Institute of Advanced Technology", "IAT"],
  finance: ["International Institute of Finance", "IIF"],
};

const namedBuildings: Record<string, NamePair | undefined> = {
  n10582890764: ["University Motto Inscription", "University Motto"],
  "east.teaching-1": ["First Teaching Building", "Teaching 1"],
  "east.teaching-2": ["Second Teaching Building", "Teaching 2"],
  "east.teaching-5": ["Fifth Teaching Building", "Teaching 5"],
  "west.teaching-3-ab": ["Third Teaching Building A and B", "Teaching 3A/B"],
  "west.teaching-3-c": ["Third Teaching Building C", "Teaching 3C"],
  "middle.art": ["Art Education Center", "Art Center"],
  "middle.sports": ["Central Campus Sports Complex", "Sports Complex"],
  "east.library": ["East Campus Library", "East Library"],
  "west.library": ["West Campus Library", "West Library"],
  "south.library": ["South Campus Library", "South Library"],
  "high.library": ["Gaoxin Campus Library", "Gaoxin Library"],
  "high.activity": ["Student and Faculty Activity Center", "Activity Center"],
  "high.discipline-3": ["Academic Building 3", "Academic 3"],
  "high.education-a": ["Library and Education Center A", "Lib. & Ed. A"],
  "high.education-b": ["Library and Education Center B", "Lib. & Ed. B"],
  "high.education-c": ["Library and Education Center C", "Lib. & Ed. C"],
  "high.intelligence-a": [
    "Information and Intelligence Building A",
    "Info & Intel A",
  ],
  "high.intelligence-b": [
    "Information and Intelligence Building B",
    "Info & Intel B",
  ],
  "high.intelligence-c": [
    "Information and Intelligence Building C",
    "Info & Intel C",
  ],
  "taihu.teaching": ["Taihu Road Teaching Building", "Teaching Building"],
};

const terms: NameDictionary = {
  东区校医院: "University Hospital (East Campus)",
  "东区档案馆（214 楼）": "East Campus Archives (Building 214)",
  彼岸花: "Red Spider Lilies",
  占断群芳: "Zhanduan Qunfang",
  慢图书学术图书: "Mantu Shu Academic Books",
  鸣蛙听月: "Mingwa Tingyue",
  芦花映雪: "Luhua Yingxue",
  科技之花: "Flower of Science and Technology",
  "青年之家（中区）": "Youth Center (Central Campus)",
  悦动空间: "Yuedong Fitness",
  中区游泳馆: "Central Campus Swimming Pool",
  中区近邻宝大件服务点: "Jinlinbao Large Parcels (Central Campus)",
  "中区 5 号楼自提柜": "Pickup Lockers at Central Campus Building 5",
  "卡诗发型 科大店": "Kashi Hair Salon (USTC)",
  "青年之家（高新）": "Youth Center (Gaoxin Campus)",
  高新缝补服务站: "Gaoxin Clothing Repair",
  一站式服务中心: "One-stop Service Center",
  东区师生活动中心六楼: "6F, East Campus Student and Faculty Activity Center",
  东区师生活动中心一楼北厅:
    "North Hall, 1F, East Campus Student and Faculty Activity Center",
  东区老图书馆一楼行政服务中心:
    "Administration Center, 1F, East Campus Old Library",
  东区师生活动中心一楼一卡通服务中心门口:
    "By the Campus Card Center entrance, 1F, East Campus Student and Faculty Activity Center",
  "第三教学楼 B 区一楼外厅": "Outer lobby, 1F, Third Teaching Building B",
  "中区学生公寓 1 号楼架空层 · 科学大道一侧":
    "Open ground floor, Central Campus Residence 1, Kexue Avenue side",
  中区艺术教学中心三楼: "3F, Central Campus Art Education Center",
  中区综合体育中心内: "Inside the Central Campus Sports Complex",
  "中区 6 号楼楼下": "At the foot of Central Campus Building 6",
  "中区 5 号楼楼下": "At the foot of Central Campus Building 5",
  "高新师生活动中心 107 室":
    "Room 107, Gaoxin Student and Faculty Activity Center",
  "师生活动中心 306 室": "Room 306, Student and Faculty Activity Center",
  "学生公寓 3 号楼便民服务站，进门左转":
    "Turn left inside the service station at Residence 3",
  "东校区 214 楼 · 东活广场南":
    "Building 214, south of East Campus Activity Center Plaza",
  "中区学生公寓 1 号楼西附楼 3 层":
    "3F, West Annex, Central Campus Residence 1",
  "中区学生公寓 1 号楼西附楼入口旁":
    "By the West Annex entrance, Central Campus Residence 1",
  南七街道金寨路和黄山路交口往南100米高科技广场北一座:
    "North Building 1, High-Tech Plaza, 100 m south of Jinzhai Rd and Huangshan Rd, Nanqi",
  金寨路鸿基商务大楼1幢1层:
    "1F, Building 1, Hongji Business Center, Jinzhai Rd",
  金寨路91号立基大厦一层: "1F, Liji Building, 91 Jinzhai Rd",
  金寨路91号立基大厦底商: "Street-level shops, Liji Building, 91 Jinzhai Rd",
  肥西路58号兴科大厦F1层: "1F, Xingke Building, 58 Feixi Rd",
  // Indoor AED descriptions follow the locations published in the venue data.
  "1楼接待处": "1F · Reception",
  "1楼5104": "1F · Room 5104",
  "2楼英语实践中心": "2F · English Practice Center",
  "1楼、4楼排练厅": "1F and 4F · Rehearsal halls",
  "1楼门口": "1F · By the entrance",
  一楼保卫室右侧: "1F · To the right of the security office",
  "1楼107": "1F · Room 107",
  "1楼第三教室": "1F · Classroom 3",
  "1楼楼梯口": "1F · By the stairs",
  "1楼大厅": "1F · Lobby",
  "1楼大厅校训": "1F · By the university motto in the lobby",
  "1楼电三楼走廊": "1F · Electrical Engineering Building 3 corridor",
  "1楼计算机教学实验室1号厅": "1F · Computer Teaching Lab, Hall 1",
  "1层112": "1F · Room 112",
  "1层电梯口": "1F · By the elevator",
  "1楼南门服务台": "1F · South entrance service desk",
  "1楼教三A楼服务台": "1F · Teaching Building 3A service desk",
  "1楼校医院门口": "1F · By the university hospital entrance",
  "1楼大厅右侧": "1F · Right side of the lobby",
  "1楼西门": "1F · West entrance",
  "2楼大平台左侧": "2F · Left side of the large platform",
  "1楼116": "1F · Room 116",
  "综合馆、训练馆、游泳馆":
    "Main sports hall, training hall, and swimming hall",
  第一教学楼: "First Teaching Building",
  第二教学楼: "Second Teaching Building",
  第三教学楼: "Third Teaching Building",
  第五教学楼: "Fifth Teaching Building",
  一教: "Teaching 1",
  二教: "Teaching 2",
  三教: "Teaching 3",
  五教: "Teaching 5",
  "三教 A、B 楼": "Teaching 3A/B",
  "三教 C 楼": "Teaching 3C",
  "第三教学楼 A、B 楼": "Third Teaching Building A and B",
  "第三教学楼 C 楼": "Third Teaching Building C",
  东校区: "East Campus",
  东区: "East",
  西校区: "West Campus",
  西区: "West",
  中校区: "Central Campus",
  中区: "Central",
  北校区: "North Campus",
  北区: "North",
  南校区: "South Campus",
  南区: "South",
  高新区: "Gaoxin Campus",
  高新校区: "Gaoxin Campus",
  高新: "Gaoxin",
  太湖路园区: "Taihu Road Campus",
  国际金融研究院: "International Institute of Finance",
  国金院: "International Institute of Finance",
  先进技术研究院: "Institute of Advanced Technology",
  先研院: "Institute of Advanced Technology",
  中国科学技术大学医院: "USTC Hospital",
  中国科大博物馆: "USTC Museum",
  中国科学技术大学出版社: "USTC Press",
  中国科学技术大学科技商学院: "USTC School of Science and Technology Business",
  中国科学技术大学北区正门: "North Campus Main Gate",
  中国科学技术大学同步辐射实验室西门:
    "National Synchrotron Radiation Laboratory West Gate",
  同步辐射实验室北门: "Synchrotron Lab North Gate",
  艺术教学中心: "Art Education Center",
  现代艺术中心: "Modern Art Center",
  "艺术中心旧标注（位置待核）": "Former Art Center pin (unverified location)",
  综合体育中心: "Sports Complex",
  综合体育馆: "Sports Hall",
  师生活动中心: "Student and Faculty Activity Center",
  体育训练中心: "Sports Training Center",
  体育教学部: "Physical Education Department",
  教工食堂: "Faculty Dining Hall",
  教材书库: "Textbook Repository",
  艺术中心: "Art Center",
  先研院实验楼: "IAT Laboratory Building",
  科研楼: "Research Building",
  研究楼: "Research Building",
  实验楼: "Laboratory Building",
  服务楼: "Services Building",
  档案馆: "University Archives",
  太湖路档案馆: "Taihu Road Archives",
  门岗: "Guard Post",
  化学品存放仓库: "Chemical Storage",
  化学与材料科学学院: "School of Chemistry and Materials Science",
  计算小楼: "Computing Building",
  东活广场: "East Campus Activity Center Plaza",
  西活广场: "West Campus Activity Center Plaza",
  环境与资源楼: "Environment and Resources Building",
  能源保障中心: "Energy Services Center",
  校车队: "Campus Shuttle Depot",
  校车管理中心: "Campus Shuttle Administration",
  东区物理学院楼: "East Campus School of Physical Sciences",
  东区近代物理楼: "East Campus Modern Physics Building",
  东区新数学楼: "East Campus New Mathematics Building",
  东区陶瓷艺术中心: "East Campus Ceramic Art Center",
  "国际学院（国际合作与交流部）":
    "International College (International Cooperation and Exchange)",
  管理科学教学科研楼: "Management Science Teaching and Research Building",
  管理学院MBA中心: "School of Management MBA Center",
  人文与社会科学学院: "School of Humanities and Social Sciences",
  少年班学院: "School of the Gifted Young",
  地球和空间科学前沿研究中心: "Research Center for Earth and Space Sciences",
  理化大楼: "Physics and Chemistry Building",
  理化广场: "Physics and Chemistry Plaza",
  可再生资源与洁净能源实验室: "Renewable Resources and Clean Energy Laboratory",
  单分子科学楼: "Single Molecule Science Building",
  化学实验楼: "Chemistry Laboratory Building",
  急诊部: "Emergency Department",
  固态量子芯片实验室: "Solid-State Quantum Chip Laboratory",
  退休教职工活动中心: "Retired Staff Activity Center",
  裙楼: "Podium Building",
  天文学系天文台: "Astronomy Observatory",
  专家楼: "Visiting Scholars' Residence",
  天文学系: "Department of Astronomy",
  物理学院: "School of Physical Sciences",
  "物理学系旧标注（现址待核）":
    "Former Physics Department pin (unverified location)",
  μSTC缪子成像探测器: "μSTC Muon Imaging Detector",
  环境科学与工程系: "Department of Environmental Science and Engineering",
  地球与空间科学学院: "School of Earth and Space Sciences",
  管理学院: "School of Management",
  公共事务学院: "School of Public Affairs",
  马克思主义学院: "School of Marxism",
  中科超市: "Zhongke Supermarket",
  科西水果店: "Kexi Fruit Shop",
  西区报亭: "West Campus Newsstand",
  特种实验室: "Specialized Laboratory",
  激波风动流体力学实验室: "Shock Wave and Wind Tunnel Laboratory",
  变电所: "Electrical Substation",
  开关站: "Switching Station",
  热交换站: "Heat Exchange Station",
  西区生命科学楼: "West Campus Life Sciences Building",
  科技实验楼: "Science and Technology Laboratory Building",
  西区专家楼: "West Campus Visiting Scholars' Residence",
  工程实验小楼: "Engineering Laboratory Annex",
  用户实验楼: "User Laboratory Building",
  学术报告厅: "Academic Lecture Hall",
  八角亭: "Octagonal Pavilion",
  国家同步辐射实验室大厅: "National Synchrotron Radiation Laboratory Hall",
  光束线调试间: "Beamline Commissioning Room",
  红外激光实验大厅: "Infrared Laser Laboratory Hall",
  自由电子激光综合装置区: "Free-Electron Laser Facility",
  综合调试间: "Commissioning Room",
  光学元件实验室: "Optical Components Laboratory",
  主光源: "Main Light Source",
  大型反场箍缩磁约束聚变实验装置: "Reversed-Field Pinch Fusion Facility",
  仓库: "Storage Building",
  四合院: "Courtyard Building",
  医学前沿科学和计算智能前沿技术研究中心:
    "Research Center for Medical Science and Computational Intelligence",
  "近邻宝校园快递服务中心（西区）": "Jinlinbao Parcel Center (West Campus)",
  相衬CT实验室: "Phase-Contrast CT Laboratory",
  软物质实验室: "Soft Matter Laboratory",
  合肥先进光源预研楼: "Hefei Advanced Light Source Research Building",
  工程学院实验楼: "School of Engineering Science Laboratory Building",
  也西湖学术交流中心: "Yexi Lake Academic Exchange Center",
  西区水果店: "West Campus Fruit Shop",
  西三餐厅: "West Campus Dining Hall 3",
  正阳楼餐厅: "Zhengyang Dining Hall",
  科大糕点: "USTC Bakery",
  金桔园餐厅: "Jinjuyuan Dining Hall",
  芳华餐厅: "Fanghua Dining Hall",
  西苑餐厅: "Xiyuan Dining Hall",
  "西苑 · 芳华餐厅": "Xiyuan and Fanghua Dining Halls",
  "西苑餐厅 · 芳华餐厅": "Xiyuan and Fanghua Dining Halls",
  西区教工餐厅: "West Campus Faculty Dining Hall",
  打印与电子用品店: "Print and Electronics Shop",
  信息科学技术学院: "School of Information Science and Technology",
  电子工程与信息科学系:
    "Department of Electronic Engineering and Information Science",
  自动化系: "Department of Automation",
  计算机科学与技术学院: "School of Computer Science and Technology",
  人工智能与数据科学学院: "School of Artificial Intelligence and Data Science",
  基础医学院: "School of Basic Medical Sciences",
  核科学技术学院: "School of Nuclear Science and Technology",
  工程科学学院: "School of Engineering Science",
  近代力学系: "Department of Modern Mechanics",
  医学中心楼: "Medical Center",
  应用化学楼: "Applied Chemistry Building",
  桃李苑餐厅: "Taoliyuan Dining Hall",
  创新创业展览: "Innovation and Entrepreneurship Exhibition",
  融合楼: "Fusion Research Building",
  等离子体楼: "Plasma Research Building",
  继续教育学院: "School of Continuing Education",
  南区实验二楼: "South Campus Laboratory Building 2",
  南区实验一楼: "South Campus Laboratory Building 1",
  教工公寓: "Faculty Residence",
  高新运动场看台: "Gaoxin Sports Field Grandstand",
  报告厅: "Lecture Hall",
  未来中心: "Future Center",
  人才公寓: "IAT Residence",
  一号嵌入式研发楼: "Embedded Systems Research and Development Building 1",
  机研所: "Machinery Research Institute",
  "肯德基(合肥科大店)": "KFC (Hefei USTC)",
  "汉堡王(立基大厦)": "Burger King (Liji Building)",
  "瑞幸咖啡(立基大厦店)": "Luckin Coffee (Liji Building)",
  "瑞幸咖啡(兴科大厦店)": "Luckin Coffee (Xingke Building)",
  "高科技广场（北区）": "High-Tech Plaza (North)",
  "高科技广场（南区）": "High-Tech Plaza (South)",
  一鉴亭: "Yijian Pavilion",
  一心亭: "Yixin Pavilion",
  石榴园: "Pomegranate Garden",
  Cu放射源: "Copper Radiation Source",
  "桃花坞（刘斌湖）": "Taohuawu (Liubin Lake)",
  科大眼镜: "Keda Optics",
  桂兰洗衣店: "Guilan Laundry",
  东区近邻宝: "Jinlinbao Parcels (East Campus)",
  中科大用户协会: "USTC User Association",
  创新创业学院: "School of Innovation and Entrepreneurship",
  "公寓2、4号楼连廊": "Residence 2–4 Walkway",
  "公寓5、6号楼连廊": "Residence 5–6 Walkway",
  创研天街: "Chuangyan Skywalk",
  费比欧披萨餐厅: "Fabio's Pizza",
  "高新学生食堂 A 区": "Gaoxin Campus Student Dining Hall A",
  "高新学生食堂 B 区": "Gaoxin Campus Student Dining Hall B",
  体育馆与学生食堂连廊: "Sports Hall to Student Dining Hall Walkway",
  化材学院行政楼: "Chemistry and Materials Administration Building",
  "能源楼（本科生院）": "Energy Building (Undergraduate School)",
  "东区行政楼（218 楼）": "East Campus Administration (Building 218)",
  "东区办公楼（老图书馆）": "East Campus Offices (Old Library)",
  东区老北门旧址: "Former North Gate (East Campus)",
  西区北门题词碑: "West Campus North Gate Inscription",
  西大门内题词碑: "West Gate Inscription",
  "中国科大西区（合肥科技馆）":
    "USTC West Campus (Hefei Science and Technology Museum)",
  中国科大东区北: "USTC East Campus North",
  中国科大北区: "USTC North Campus",
  中国科大: "USTC",
  科大东区: "USTC East Campus",
  中科大高新园区: "USTC Gaoxin Campus",
  中科大高新校区: "USTC Gaoxin Campus",
  中科大先研院: "USTC Institute of Advanced Technology",
  华罗庚像西侧下客点: "Drop-off west of the Hua Luogeng statue",
  北区南门对面: "Across from the North Campus South Gate",
  北区南门旁: "Beside the North Campus South Gate",
  国金院北门: "IIF North Gate",
  太湖路西侧通道: "Taihu Road Campus West Entrance",
  合肥科技馆: "Hefei Science and Technology Museum",
  "合肥科技馆（黄山路馆）":
    "Hefei Science and Technology Museum (Huangshan Road)",
  "省第二医院（黄山路院区）":
    "Anhui Second Provincial Hospital (Huangshan Road)",
  安医附院: "Anhui Medical University First Affiliated Hospital",
  市六院: "Hefei Sixth Hospital",
  中国声谷: "China Speech Valley",
  复兴家园: "Fuxing Jiayuan",
  高新区管委会: "Gaoxin District Administration",
  量子科技创新院东: "Quantum Innovation Institute East",
  滨湖时代广场: "Binhu Times Plaza",
  合家福购物广场: "Hejiafu Shopping Plaza",
  太湖路西: "West Taihu Road",
  稻香村: "Daoxiangcun",
  南七里: "Nanqili",
  墩塘: "Duntang",
  卫塘: "Weitang",
  五里冲: "Wulichong",
  复兴集: "Fuxingji",
  西区气膜馆: "West Campus Sports Dome",
  东区大礼堂: "East Campus Auditorium",
  水上报告厅: "Lakeside Lecture Hall",
  理化科学实验中心: "Physical and Chemical Sciences Laboratory Center",
  创新实践基地: "Innovation and Practice Center",
  人事证明自助打印机: "Staff Certificate Kiosk",
  学生交流中心: "Student Exchange Center",
  学生服务部: "Student Services",
  心理健康中心: "Mental Health Center",
  校史馆: "University History Museum",
  快递柜: "Parcel Lockers",
  自助银行: "ATM",
  邮筒: "Post Box",
  便利店: "Convenience Store",
  公共卫生间: "Public Restroom",
  国旗台: "Flag Platform",
  建筑出入口: "Building Entrance",
  未命名建筑: "Unnamed Building",
  未命名门点: "Unnamed Entrance",
  羽毛球场: "Badminton Courts",
  网球场: "Tennis Courts",
  篮球场: "Basketball Courts",
  排球场: "Volleyball Courts",
  足球场: "Football Pitch",
  运动场地: "Sports Ground",
  田径跑道: "Running Track",
  跑道: "Running Track",
  跳高区: "High Jump Area",
  小西门: "Small West Gate",
  西南门: "Southwest Gate",
  幼儿园门: "Kindergarten Gate",
  郭沫若广场: "Guo Moruo Square",
  严济慈广场: "Yan Jici Square",
  郭沫若先生像: "Guo Moruo Statue",
  赵忠尧先生像: "Zhao Zhongyao Statue",
  郭永怀像: "Guo Yonghuai Statue",
  华罗庚像: "Hua Luogeng Statue",
  钱临照像: "Qian Linzhao Statue",
  杨振宁像: "Yang Chen-Ning Statue",
  严济慈像: "Yan Jici Statue",
  钱学森像: "Qian Xuesen Statue",
  贝时璋像: "Bei Shizhang Statue",
  孺子牛雕塑: "Ruziniu Sculpture",
  眼镜湖西湖: "Yanjing Lake West",
  眼镜湖东湖: "Yanjing Lake East",
  也西湖: "Yexi Lake",
  永怀湖: "Yonghuai Lake",
  二里河: "Erli River",
  樱花大道: "Cherry Blossom Avenue",
  樱花主题游园: "Cherry Blossom Garden",
  "8348咖啡馆": "8348 Café",
  中国移动: "China Mobile",
  中国电信: "China Telecom",
  中通快递: "ZTO Express",
  申通快递: "STO Express",
  韵达速递: "Yunda Express",
  圆通速递: "YTO Express",
  京东物流: "JD Logistics",
  肯德基: "KFC",
  汉堡王: "Burger King",
  瑞幸咖啡: "Luckin Coffee",
  东一路: "Dongyi Road",
  东二路: "Donger Road",
  东升路: "Dongsheng Road",
  中直路: "Zhongzhi Road",
  勤奋路: "Qinfen Road",
  四牌楼路: "Sipailou Road",
  天使路: "Tianshi Road",
  孺子牛路: "Ruziniu Road",
  志学路: "Zhixue Road",
  瀚海路: "Hanhai Road",
  玉泉北路: "Yuquan North Road",
  玉泉南路: "Yuquan South Road",
  理化路: "Lihua Road",
  石榴园路: "Shiliuyuan Road",
  红专路: "Hongzhuan Road",
  绿茵路: "Lüyin Road",
  芳草路: "Fangcao Road",
  郭沫若路: "Guo Moruo Road",
  励学路: "Lixue Road",
  同一路: "Tongyi Road",
  同二路: "Tonger Road",
  同三路: "Tongsan Road",
  寰宇东路: "Huanyu East Road",
  寰宇南路: "Huanyu South Road",
  寰宇西路: "Huanyu West Road",
  寰宇北路: "Huanyu North Road",
  济慈路: "Jici Road",
  环东路: "East Ring Road",
  环南路: "South Ring Road",
  环西路: "West Ring Road",
  环北路: "North Ring Road",
  理实路: "Lishi Road",
  英才路: "Yingcai Road",
  卓越东路: "Zhuoyue East Road",
  卓越南路: "Zhuoyue South Road",
  卓越西路: "Zhuoyue West Road",
  卓越北路: "Zhuoyue North Road",
  永恒路: "Yongheng Road",
  夏培肃路: "Xia Peisu Road",
  赵九章路: "Zhao Jiuzhang Road",
  赵忠尧路: "Zhao Zhongyao Road",
  华罗庚路: "Hua Luogeng Road",
  思佩桥: "Sipei Bridge",
  科学大道: "Kexue Avenue",
  黄山路: "Huangshan Road",
  金寨路: "Jinzhai Road",
  宿松路: "Susong Road",
  青弋江路: "Qingyijiang Road",
  凉泉路: "Liangquan Road",
  朱岗路: "Zhugang Road",
  太湖路: "Taihu Road",
  西太湖路: "West Taihu Road",
  肥西路: "Feixi Road",
  合作化南路: "Hezuohua South Road",
  槽郢路: "Caoying Road",
  平天湖西路: "Pingtianhu West Road",
  徽州大道: "Huizhou Avenue",
  徽州大道辅道: "Huizhou Avenue Service Road",
  水阳江路: "Shuiyangjiang Road",
  习友路: "Xiyou Road",
  马鞍山路: "Ma'anshan Road",
  望江东路: "Wangjiang East Road",
  望江西路: "Wangjiang West Road",
  燕子河路: "Yanzihe Road",
  复詹路口: "Fuzhan Road Junction",
  复创路口: "Fuchuang Road Junction",
  复文路口: "Fuwen Road Junction",
  文柏路口: "Wenbai Road Junction",
  习石路口: "Xishi Road Junction",
  创燕路口: "Chuangyan Road Junction",
  太宁路口: "Taining Road Junction",
};

const descriptiveNames: NameDictionary = {
  北门: "North Gate",
  老北门: "Old North Gate",
  北门东侧: "North Gate East Side",
  北门西侧: "North Gate West Side",
  西大门: "Main West Gate",
  正门: "Main Gate",
  西门: "West Gate",
  东门: "East Gate",
  南门: "South Gate",
  小南门: "Small South Gate",
  东南门: "Southeast Gate",
  图书馆: "Library",
  校车站: "Shuttle Stop",
  乘车区: "Shuttle Boarding Area",
  南门校车站: "South Gate Shuttle Stop",
  南门下客点: "South Gate Drop-off",
  体育馆校车站: "Sports Hall Shuttle Stop",
  学生食堂: "Student Dining Hall",
  食堂: "Dining Hall",
  运动场: "Sports Field",
  体育馆: "Sports Hall",
  地下通道: "Underpass",
  网络服务柜台: "Network Service Desk",
  师生活动中心: "Student and Faculty Activity Center",
  学生活动中心: "Student Activity Center",
  学生服务中心: "Student Services Center",
  学生生活服务中心: "Student Services Center",
  医疗服务点: "Clinic",
  医疗点: "Clinic",
  门诊部: "Outpatient Clinic",
  羽毛球馆: "Badminton Hall",
  综合体育中心: "Sports Complex",
  教学楼: "Teaching Building",
  教学行政楼: "Academic Administration Building",
  行政服务中心: "Administration Center",
  浴室: "Bathhouse",
  浴室楼: "Bathhouse",
  澡堂: "Bathhouse",
};

const campusPrefixes: Record<string, string> = {
  东校区: "East",
  东区: "East",
  西校区: "West",
  西区: "West",
  中校区: "Central",
  中区: "Central",
  北校区: "North",
  北区: "North",
  南校区: "South",
  南区: "South",
  高新校区: "Gaoxin",
  高新区: "Gaoxin",
  高新: "Gaoxin",
  太湖路: "Taihu Road",
  先研院: "IAT",
  国金院: "IIF",
};
const knownPrefixes = Object.keys(campusPrefixes);
const schoolNames: NameDictionary = {
  网络空间安全学院: "School of Cyber Science and Technology",
  微电子学院: "School of Microelectronics",
};

export function englishName<T>(raw: T): DisplayValue<T>;
export function englishName(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const name = raw.trim();
  if (Object.hasOwn(terms, name)) return terms[name] ?? name;
  if (name.startsWith("校外 · ")) {
    const address = name.slice("校外 · ".length);
    return (
      "Off campus · " +
      (Object.hasOwn(terms, address) ? (terms[address] ?? address) : address)
    );
  }

  // These forms have explicit building types and structured numbers.
  const discipline = name.match(
    /^(?:高新\s*)?(\d+)\s*号学科楼\s*([A-Z])?\s*区?$/,
  );
  if (discipline)
    return "Academic Building " + discipline.slice(1).filter(Boolean).join(" ");
  const education = name.match(/^(图书教育中心|图教|信智大楼)\s*([A-Z])\s*区$/);
  if (education)
    return (
      (education[1] === "信智大楼"
        ? "Information and Intelligence Building "
        : "Library and Education Center ") + education[2]
    );

  const residence = name.match(
    /^(.*?)(?:学生|研究生)?公寓\s*([\d、]+)\s*(?:号楼|#)$/,
  );
  if (residence) {
    const [, campus, number] = residence;
    return [
      campus ? (campusPrefixes[campus] ?? campus) : "",
      "Residence " + number.replaceAll("、", " and "),
    ]
      .filter(Boolean)
      .join(" ");
  }

  const entrance = name.match(/^(.*) · 建筑出入口$/);
  if (entrance) return englishName(entrance[1]) + " Entrance";
  const estimate = name.match(/^候选轮廓 (\d+)$/);
  if (estimate) return "Estimated Footprint " + estimate[1];
  const dorm = name.match(/^(\d+)号宿舍楼$/);
  if (dorm) return "Residence " + dorm[1];
  const science = name.match(/^(物质科学教研|化学材料)\s*([A-Z])楼$/);
  if (science)
    return (
      (science[1] === "物质科学教研"
        ? "Materials Science Building "
        : "Chemistry and Materials Building ") + science[2]
    );
  const lab = name.match(/^([电力])([一二三四五])楼$/);
  if (lab)
    return (
      (lab[1] === "电"
        ? "Electrical Engineering Building "
        : "Mechanics Building ") +
      ("一二三四五".indexOf(lab[2]) + 1)
    );
  const branch = name.match(/^(.*?)（([东南西北中]区)）$/);
  if (branch) {
    const title = schoolNames[branch[1]] || terms[branch[1]];
    if (title || branch[1] === "USTC1958")
      return (
        (title || branch[1]) + " (" + campusPrefixes[branch[2]] + " Campus)"
      );
  }

  // Translate known descriptive nouns and directional campus prefixes.
  const local = name.replace(/^中国科学技术大学|^中科大|^科大/, "");
  const prefix = knownPrefixes.find((key) => local.startsWith(key));
  if (prefix) {
    const rest = local.slice(prefix.length).trim();
    const [, direction, number] = rest.match(/^(北门)\s*(\d+)$/) || [];
    if (direction) return campusPrefixes[prefix] + " North Gate " + number;
    const building = rest.match(/^(\d+)\s*号楼$/);
    if (building)
      return campusPrefixes[prefix] + " Campus Building " + building[1];
    if (Object.hasOwn(descriptiveNames, rest) && descriptiveNames[rest])
      return campusPrefixes[prefix] + " Campus " + descriptiveNames[rest];
  }
  return raw;
}

export function displayName<T>(raw: T): DisplayValue<T>;
export function displayName(raw: unknown): unknown {
  return english ? englishName(raw) : raw;
}

function buildingNames(key: string | null | undefined) {
  return key && Object.hasOwn(namedBuildings, key)
    ? namedBuildings[key]
    : undefined;
}
export function buildingEnglishNames(key: string | null | undefined) {
  const names = buildingNames(key) ?? [];
  if (key === "west.teaching-3-ab" || key === "west.teaching-3-c")
    return [...names, "Third Teaching Building", "Teaching Building 3"];
  const teaching = /\.teaching-(\d)$/.exec(key ?? "");
  return teaching ? [...names, "Teaching Building " + teaching[1]] : names;
}

export function englishPlace(f: NamedPlace) {
  const names = buildingNames(f.key);
  if (names) return names[0];
  const translated = englishName(f.name);
  if (translated !== f.name) return translated;
  if (/^\d+#$/.test(f.name)) return "Building " + f.name.slice(0, -1);
  return translated;
}

export function shortEnglishPlace(f: NamedPlace, label: string) {
  const names = buildingNames(f.key);
  if (names) return names[1];
  const name = englishName(label);
  const campus = englishCampuses[f.campus ?? ""]?.[1];
  if (!campus) return name;
  return name.replace(campus + " Campus ", campus + " ");
}
