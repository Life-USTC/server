export type SectionLocalizedName = {
  nameCn?: string | null;
  nameEn?: string | null;
  namePrimary?: string | null;
  nameSecondary?: string | null;
};

export type SectionPrimaryName = (item?: SectionLocalizedName | null) => string;

export type SectionBasicInfoCopy = {
  totalPeriods: string;
  actualPeriods: string;
  assessmentMode: string;
  gradingScheme: string;
  teachingRole: string;
  adminClasses: string;
  basicInfo: string;
  basicInfoDescription: string;
  campus: string;
  credits: string;
  department: string;
  examMode: string;
  moreSectionFacts: string;
  noSemester: string;
  notAvailable: string;
  otherSections: string;
  period: string;
  timesPerWeek: string;
  periodsPerWeek: string;
  remark: string;
  roomType: string;
  scheduleRemark: string;
  sectionCode: string;
  semester: string;
  summaryCapacityMeta: string;
  teachLanguage: string;
  viewAllCourseSections: string;
};

export type SectionCommonInfoCopy = {
  undergraduateGraduate: string;
};

export type SectionRelatedSummary = {
  code: string;
  jwId: number | string;
  semester?: {
    nameCn?: string | null;
  } | null;
  teachers?: SectionLocalizedName[];
};

export type SectionBasicInfo = {
  teacherAssignments?: Array<{
    role?: string | null;
    teacherLessonType?: SectionLocalizedName | null;
  }>;
  actualPeriods?: number | null;
  adminClasses: SectionLocalizedName[];
  campus?: SectionLocalizedName | null;
  code: string;
  course: SectionLocalizedName & {
    jwId: number | string;
  };
  credits?: number | null;
  examMode?: SectionLocalizedName | null;
  graduateAndPostgraduate?: boolean | null;
  limitCount?: number | null;
  openDepartment?: SectionLocalizedName | null;
  period?: number | null;
  periodsPerWeek?: number | null;
  remark?: string | null;
  roomType?: SectionLocalizedName | null;
  otherCourseSections: SectionRelatedSummary[];
  otherCourseSectionCount: number;
  scheduleRemark?: string | null;
  semester?: {
    nameCn?: string | null;
  } | null;
  stdCount?: number | null;
  teachLanguage?: SectionLocalizedName | null;
  timesPerWeek?: number | null;
};

export type SectionTeacherSummary = SectionLocalizedName & {
  teacherTitle?: SectionLocalizedName | null;
  department?: SectionLocalizedName | null;
  id: number | string;
};

export type SectionTeacherCopy = {
  noTeachersListed: string;
  teachers: string;
  teachersDescription: string;
};

export type SectionTeacherName = (teacher: SectionTeacherSummary) => string;
