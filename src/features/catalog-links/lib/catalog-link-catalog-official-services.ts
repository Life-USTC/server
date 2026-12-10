import type { CatalogLinkItem } from "./catalog-link-catalog";

export const CLASSROOM_AVAILABILITY_LINK = {
  slug: "classroom-availability",
  title: "空闲教室",
  url: "https://catalog.ustc.edu.cn/query/classroom",
  description: "按日期和教学楼查询教室使用情况，可筛选空闲教室。",
  localizations: {
    "en-us": {
      title: "Free Classrooms",
      description: "Find available classrooms by date and teaching building.",
    },
  },
  category: "academic",
  icon: "school",
} satisfies CatalogLinkItem;

export const CAMPUS_MAP_LINK = {
  slug: "campus-map",
  title: "校园地图",
  url: "https://map.ustc.edu.cn/",
  description: "查找各校区的楼宇、生活设施和校内路线。",
  localizations: {
    "en-us": {
      title: "Campus Map",
      description: "Find buildings, services, and directions across campuses.",
    },
  },
  category: "campus",
  icon: "building",
} satisfies CatalogLinkItem;

export const UNION_TICKETING_LINK = {
  slug: "union-ticketing",
  title: "工会票务",
  url: "https://ghticket.ustc.edu.cn/",
  description: "登录学校账户，为校园演出和电影订票选座。",
  localizations: {
    "en-us": {
      title: "Union Ticketing",
      description:
        "Sign in with a USTC account to reserve seats for campus shows and screenings.",
    },
  },
  category: "services",
  icon: "monitor-play",
} satisfies CatalogLinkItem;

export const USTC_OFFICIAL_SERVICE_LINKS: CatalogLinkItem[] = [
  CLASSROOM_AVAILABILITY_LINK,
  {
    slug: "campus-payments",
    title: "缴费大厅",
    url: "https://revenues.ustc.edu.cn/",
    description: "登录学校账户，查询和缴纳学费、住宿费等费用。",
    localizations: {
      "en-us": {
        title: "Campus Payments",
        description:
          "Sign in with a USTC account to check and pay tuition and housing fees.",
      },
    },
    category: "services",
    icon: "clipboard-list",
  },
  {
    slug: "teaching-evaluation",
    title: "教评系统",
    url: "https://tqm.ustc.edu.cn/",
    description: "通过教学质量管理平台完成期中和期末评教。",
    localizations: {
      "en-us": {
        title: "Teaching Evaluation",
        description: "Complete midterm and end-of-term teaching evaluations.",
      },
    },
    category: "academic",
    icon: "clipboard-list",
  },
  UNION_TICKETING_LINK,
  {
    slug: "learning-resources",
    title: "科教融合学习资源",
    url: "https://learn.ustc.edu.cn/",
    description: "查找课程、讲座和学术视频，部分资源限校园网访问。",
    localizations: {
      "en-us": {
        title: "Learning Resources",
        description:
          "Browse courses, lectures, and academic videos. Some resources require the campus network.",
      },
    },
    category: "academic",
    icon: "monitor-play",
  },
  {
    slug: "meeting-services",
    title: "会议服务",
    url: "https://hy.ustc.edu.cn/",
    description: "查询和预约公共会议室。",
    localizations: {
      "en-us": {
        title: "Meeting Services",
        description: "Find and reserve shared meeting rooms.",
      },
    },
    category: "services",
    icon: "building",
  },
  {
    slug: "electronic-signature",
    title: "电子签署",
    url: "https://esign.ustc.edu.cn/e-doc/esign",
    description: "登录统一电子签署平台，办理文件签署和电子签章。",
    localizations: {
      "en-us": {
        title: "Electronic Signatures",
        description:
          "Sign in to the university platform to sign or seal documents electronically.",
      },
    },
    category: "services",
    icon: "clipboard-list",
  },
  {
    slug: "library-catalog",
    title: "馆藏查询",
    url: "https://opac.lib.ustc.edu.cn/opac/search.php",
    description: "检索图书馆馆藏书目（OPAC），查看图书所在馆和借阅状态。",
    localizations: {
      "en-us": {
        title: "Library Catalog",
        description:
          "Search the library catalog (OPAC) for book locations and availability.",
      },
    },
    category: "academic",
    icon: "book-open",
  },
  {
    slug: "gaoxin-study-room-booking",
    title: "高新研讨室预约",
    url: "https://hs.lib.ustc.edu.cn/",
    description: "预约高新校区图书馆交流体验中心的研讨室。",
    localizations: {
      "en-us": {
        title: "Gaoxin Study Room Booking",
        description: "Reserve a discussion room at the Gaoxin Campus Library.",
      },
    },
    category: "academic",
    icon: "building",
  },
  CAMPUS_MAP_LINK,
  {
    slug: "visitor-entry",
    title: "亲友入校",
    url: "https://id.ustc.edu.cn/cas/login?service=https%3A%2F%2Fbwcqyrx.ustc.edu.cn%2Fweixin%2Fvalidate",
    description: "师生通过学校统一身份认证为来访亲友发起入校申请并查看进度。",
    localizations: {
      "en-us": {
        title: "Visitor Entry",
        description:
          "Sign in with a USTC account to request campus entry for friends or family and check its status.",
      },
    },
    category: "services",
    icon: "users",
  },
  {
    slug: "campus-network-self-service",
    title: "校园网络自助",
    url: "https://zczx.ustc.edu.cn/",
    description: "申请网络账号、重置网络通密码和查询网络账单。",
    localizations: {
      "en-us": {
        title: "Campus Network Self-Service",
        description:
          "Apply for a network account, reset your network password, and check network bills.",
      },
    },
    category: "services",
    icon: "network",
  },
  {
    slug: "student-travel-registration",
    title: "学生离返校登记",
    url: "https://lfxdj.ustc.edu.cn/",
    description: "登录学校账户，办理学生离校和返校报备。",
    localizations: {
      "en-us": {
        title: "Student Departure and Return Registration",
        description:
          "Sign in with a USTC account to register your departure from campus and return.",
      },
    },
    category: "services",
    icon: "clipboard-list",
  },
  {
    slug: "west-study-room-booking",
    title: "西区研讨室预约",
    url: "https://ic.lib.ustc.edu.cn/",
    description: "预约西区图书馆未来学习中心的研讨室。",
    localizations: {
      "en-us": {
        title: "West Campus Study Room Booking",
        description: "Reserve a discussion room at the West Campus Library.",
      },
    },
    category: "academic",
    icon: "building",
  },
  {
    slug: "vista-global-learning",
    title: "全球化学习平台 VISTA",
    url: "https://vista.ustc.edu.cn/",
    description: "查看校际交流项目，办理交流申请和公派出境报备。",
    localizations: {
      "en-us": {
        title: "VISTA Global Learning Platform",
        description:
          "Find exchange programs, apply to participate, and register university-sponsored travel abroad.",
      },
    },
    category: "academic",
    icon: "graduation-cap",
  },
  {
    slug: "language-activity-booking",
    title: "外语活动预约",
    url: "https://roombooking.cmet.ustc.edu.cn/protal/",
    description: "预约英语角、Office Hour 和口语实践课等外语学习活动。",
    localizations: {
      "en-us": {
        title: "Language Activity Booking",
        description:
          "Book English Corner, office hours, and speaking practice.",
      },
    },
    category: "academic",
    icon: "school",
  },
  {
    slug: "student-housing",
    title: "学生之家",
    url: "https://zhusu.ustc.edu.cn/homedl/sso-client/index",
    description: "查看住宿信息和入住码，进入调宿、退宿等办理入口。",
    localizations: {
      "en-us": {
        title: "Student Housing",
        description:
          "View housing details and your check-in code, and access room transfer and checkout services.",
      },
    },
    category: "services",
    icon: "building",
  },
  {
    slug: "sports-venue-booking",
    title: "体育场馆预约指南",
    url: "https://bwc.ustc.edu.cn/2025/1120/c39434a709626/page.htm",
    description:
      "查看学校的场地预约说明，在「中国科大保卫与校园管理处」微信公众号选择「体育场馆预约」。",
    localizations: {
      "en-us": {
        title: "Sports Venue Booking Guide",
        description:
          "Read the university guide and book through the campus security office’s official WeChat account.",
      },
    },
    category: "services",
    icon: "building",
  },
];
