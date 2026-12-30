import { officialAcademicProfileSchema } from "@/features/catalog/lib/official-academic-profile";

type Validator = (value: unknown) => boolean;

/** Require precisely the public fields, recursively, before sharing a cache record. */
function record(fields: Record<string, Validator>): Validator {
  const validators = Object.assign(Object.create(null), fields) as Record<
    string,
    Validator
  >;
  const count = Object.keys(fields).length;
  return (value) => {
    if (value === null || typeof value !== "object" || Array.isArray(value))
      return false;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return false;

    const keys = Object.keys(value);
    const input = value as Record<string, unknown>;
    if (keys.length !== count) return false;
    for (const key of keys) {
      if (!validators[key]?.(input[key])) return false;
    }
    return true;
  };
}

const string: Validator = (value) => typeof value === "string";
const nullable =
  (validate: Validator): Validator =>
  (value) =>
    value === null || validate(value);
const arrayOf =
  (validate: Validator): Validator =>
  (value) =>
    Array.isArray(value) && value.every(validate);
const nullableString = nullable(string);
const localizedNameFields = {
  nameCn: string,
  nameEn: nullableString,
  namePrimary: string,
  nameSecondary: nullableString,
};
const localizedName = record(localizedNameFields);
const nullableName = nullable(localizedName);
const nullableNumber = nullable(Number.isFinite);
const sectionCount = record({
  sections: (value) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
});
const sectionFields = {
  jwId: Number.isSafeInteger,
  code: string,
  teachers: arrayOf(localizedName),
  semester: nullable(record({ nameCn: string })),
};
const pageFields = {
  ...localizedNameFields,
  id: Number.isSafeInteger,
  _count: sectionCount,
};

export const isCoursePageCore = record({
  course: record({
    ...pageFields,
    jwId: Number.isSafeInteger,
    code: string,
    educationLevel: nullableName,
    category: nullableName,
    classType: nullableName,
    type: nullableName,
    sections: arrayOf(
      record({
        ...sectionFields,
        campus: nullableName,
        stdCount: nullableNumber,
        limitCount: nullableNumber,
      }),
    ),
  }),
  officialProfile: nullable(
    (value) => officialAcademicProfileSchema.safeParse(value).success,
  ),
});

// These contact fields are published for teachers. Extra fields cannot enter
// the anonymous cache, even when every expected public field is present.
export const isTeacherPageCore = record({
  ...pageFields,
  email: nullableString,
  telephone: nullableString,
  mobile: nullableString,
  address: nullableString,
  department: nullableName,
  teacherTitle: nullableName,
  sections: arrayOf(
    record({
      ...sectionFields,
      course: localizedName,
      credits: nullableNumber,
    }),
  ),
});
