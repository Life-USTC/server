export const pageInfoFields = /* GraphQL */ `
  page
  pageSize
  total
  totalPages
`;

export const semesterFields = /* GraphQL */ `
  id
  jwId
  code
  nameCn
  startDate
  endDate
`;

export const courseFields = /* GraphQL */ `
  id
  jwId
  code
  nameCn
  nameEn
  category {
    id
    nameCn
    nameEn
  }
  classType {
    id
    nameCn
    nameEn
  }
  educationLevel {
    id
    nameCn
    nameEn
  }
`;

export const sectionFields = /* GraphQL */ `
  id
  jwId
  code
  credits
  period
  periodsPerWeek
  timesPerWeek
  stdCount
  limitCount
  remark
  course {
    id
    jwId
    code
    nameCn
    nameEn
  }
  semester {
    ${semesterFields}
  }
  campus {
    id
    jwId
    code
    nameCn
    nameEn
  }
  openDepartment {
    id
    code
    nameCn
    nameEn
  }
`;

export const teacherFields = /* GraphQL */ `
  id
  jwId
  personId
  code
  nameCn
  nameEn
  email
  telephone
  mobile
  address
  department {
    id
    code
    nameCn
    nameEn
  }
  teacherTitle {
    id
    nameCn
    nameEn
  }
  sectionCount
`;

export const busRouteFields = /* GraphQL */ `
  id
  nameCn
  nameEn
  descriptionPrimary
  stops {
    stopOrder
    campusId
    campusName
  }
`;

export const todoFields = /* GraphQL */ `
  id
  title
  content
  priority
  completed
  dueAt
  createdAt
  updatedAt
`;

// Keep the original indentation of the registered v1 document.
export const youngEventDetailFields = /* GraphQL */ `youngId
            name
            category
            department
            organizer
            organizerId
            organizingUnit { sourceId name }
            status
            location
            imageUrl
            hours
            capacity
            appliedCount
            startAt
            endAt
            applyStartAt
            applyEndAt
            isActive
            sourceMissing
            lastSeenAt
            createdAt
            activityLevel
            module
            form
            grades
            sponsor
            contactName
            contactTel
            duration
            serviceHour
            sumHours
            sumPersons
            partakeNum
            favCount
            limitNum
            createdAtUpstream
            auditedAt
            updatedAtUpstream
            places {
              placeInfo
              placeSt
              placeEt
            }
            description
            participationNotes
            sponsors { sourceId name }
            organizers { sourceId name }
            seriesParent { youngId name }
            seriesSessions { youngId name startAt endAt location }`;
