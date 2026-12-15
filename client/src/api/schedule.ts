// 课程目录、作息节次与班级课表前端接口封装。
import { download, get, getWithPagination, post } from './index';

export interface CourseView {
  id: string;
  name: string;
  code?: string;
  category?: string;
  description?: string;
  totalHours?: number;
  orgDeptId?: string;
  orgDeptName?: string;
  shared?: boolean;
  defaultRepoId?: string;
  defaultRepoName?: string;
  folderId?: string;
  status: number;
  createAt?: string;
  createBy?: string;
  manageable?: boolean;
}

export interface CourseRequest {
  id?: string;
  name: string;
  code?: string;
  category?: string;
  description?: string;
  totalHours?: number;
  orgDeptId?: string;
  shared?: boolean;
  defaultRepoId?: string;
  folderId?: string;
  status?: number;
}

export interface SchedulePeriodView {
  id?: string;
  periodNo: number;
  name: string;
  startTime: string;
  endTime: string;
  sortCode?: number;
}

export interface ClassScheduleView {
  id: string;
  classId: string;
  className?: string;
  name: string;
  term?: string;
  startDate: string;
  endDate: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  publishedAt?: string;
  publishedBy?: string;
  itemCount?: number;
  canManage?: boolean;
}

export type RepoAccessMode = 'LESSON_DAY' | 'FROM_LESSON_DAY' | 'SCHEDULE';

export interface ScheduleItemConfig {
  fileIds?: string[];
  repoIds?: string[];
  repoAccessMode?: RepoAccessMode;
  summary?: string;
  allowTeacherOverlap?: boolean;
}

export interface ScheduleItemView {
  id: string;
  scheduleId: string;
  classId: string;
  className?: string;
  courseId: string;
  courseName?: string;
  courseCategory?: string;
  teacherId?: string;
  teacherName?: string;
  lessonTitle?: string;
  lessonDate: string;
  dayOfWeek: number;
  periodNo?: number;
  startAt: string;
  endAt: string;
  location?: string;
  status: 'NORMAL' | 'CANCELLED' | 'RESCHEDULED';
  scheduleStatus?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  config?: ScheduleItemConfig;
  canEdit?: boolean;
  canEditContent?: boolean;
  canDispatchExam?: boolean;
  examCount?: number;
  pendingExamCount?: number;
}

export interface ScheduleConflictView {
  type: 'CLASS' | 'TEACHER';
  conflictItemId: string;
  lessonDate?: string;
  startAt: string;
  endAt: string;
  courseName?: string;
  className?: string;
  teacherName?: string;
  message: string;
}

export interface ScheduleItemSaveResultView {
  item: ScheduleItemView;
  rescheduledExamCount: number;
  dispatchedExamWarningCount: number;
}

export interface ScheduleBatchResultView {
  createdCount: number;
  skippedConflicts: ScheduleConflictView[];
}

export const listCourses = (params?: {
  current?: number;
  pageSize?: number;
  keyword?: string;
  category?: string;
  status?: number;
  selectableOnly?: boolean;
}) => getWithPagination<CourseView>('/api/course/list', params);

export const createCourse = (data: CourseRequest) => post<CourseView>('/api/course/create', data);
export const updateCourse = (data: CourseRequest) => post<CourseView>('/api/course/update', data);
export const deleteCourse = (id: string) => post<void>('/api/course/delete', { id, name: '_' });

export const listSchedulePeriods = () => get<SchedulePeriodView[]>('/api/course/periods');
export const saveSchedulePeriods = (data: SchedulePeriodView[]) => post<void>('/api/course/periods/save', data);

export const listClassSchedules = (classId?: string) =>
  get<ClassScheduleView[]>('/api/schedule/class-schedules', classId ? { classId } : undefined);

export const saveClassSchedule = (data: {
  id?: string;
  classId: string;
  name: string;
  term?: string;
  startDate: string;
  endDate: string;
}) => post<ClassScheduleView>('/api/schedule/class-schedule/save', data);

export const publishClassSchedule = (id: string, status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') =>
  post<ClassScheduleView>('/api/schedule/class-schedule/publish', { id, status });

export const listScheduleItems = (params: {
  viewMode?: 'MY' | 'CLASS' | 'TEACHER';
  classId?: string;
  scheduleId?: string;
  teacherId?: string;
  startDate?: string;
  endDate?: string;
}) => get<ScheduleItemView[]>('/api/schedule/items', params);

export const checkScheduleConflicts = (data: {
  excludeItemId?: string;
  scheduleId?: string;
  classId?: string;
  teacherId?: string;
  startAt: string;
  endAt: string;
  allowTeacherOverlap?: boolean;
}) => post<ScheduleConflictView[]>('/api/schedule/item/check-conflict', data);

export const saveScheduleItem = (data: {
  id?: string;
  scheduleId: string;
  courseId: string;
  teacherId?: string;
  lessonTitle?: string;
  lessonDate: string;
  periodNo?: number;
  startAt: string;
  endAt: string;
  location?: string;
  config?: ScheduleItemConfig;
}) => post<ScheduleItemSaveResultView>('/api/schedule/item/save', data);

export const batchCreateScheduleItems = (data: {
  scheduleId: string;
  courseId: string;
  teacherId?: string;
  lessonTitlePrefix?: string;
  startDate: string;
  endDate: string;
  daysOfWeek: number[];
  periodNo?: number;
  startTime: string;
  endTime: string;
  location?: string;
  allowTeacherOverlap?: boolean;
  skipConflicts?: boolean;
}) => post<ScheduleBatchResultView>('/api/schedule/item/batch', data);

export const updateScheduleItemStatus = (id: string, status: 'NORMAL' | 'CANCELLED') =>
  post<ScheduleItemSaveResultView>('/api/schedule/item/status', { id, status });

export const deleteScheduleItem = (id: string) => post<void>('/api/schedule/item/delete', { id });

export interface ScheduleSelectableExamView {
  id: string;
  name: string;
  status: number;
  recommended?: boolean;
}

export interface ScheduleExamBindingView {
  id: string;
  scheduleItemId: string;
  projectId: string;
  projectName?: string;
  sessionName?: string;
  sessionId?: string;
  classResourceId?: string;
  dispatchMode: 'IMMEDIATE' | 'FIXED_TIME' | 'RELATIVE_TO_LESSON';
  relativeAnchor?: 'BEFORE_START' | 'BEFORE_END' | 'AFTER_END';
  offsetMinutes?: number;
  triggerAt: string;
  examStartAt?: string;
  examEndAt?: string;
  dispatchStatus: 'PENDING' | 'PROCESSING' | 'DISPATCHED' | 'CANCELLED' | 'FAILED';
  errorMsg?: string;
  dispatchedAt?: string;
  submittedCount?: number;
  totalStudents?: number;
}

export const listSelectableScheduleExams = (courseId?: string, keyword?: string) =>
  get<ScheduleSelectableExamView[]>('/api/schedule/exam/selectable', { courseId, keyword });

export const listScheduleExamBindings = (scheduleItemId: string) =>
  get<ScheduleExamBindingView[]>('/api/schedule/exam/list', { scheduleItemId });

export const dispatchScheduleExam = (data: {
  scheduleItemId: string;
  projectId: string;
  sessionName?: string;
  dispatchMode: 'IMMEDIATE' | 'FIXED_TIME' | 'RELATIVE_TO_LESSON';
  relativeAnchor?: 'BEFORE_START' | 'BEFORE_END' | 'AFTER_END';
  offsetMinutes?: number;
  triggerAt?: string;
  examStartAt?: string;
  examEndAt?: string;
  autoNotify?: boolean;
}) => post<ScheduleExamBindingView>('/api/schedule/exam/dispatch', data);

export const cancelScheduleExam = (id: string) => post<void>('/api/schedule/exam/cancel', { id });
export const retryScheduleExam = (id: string) => post<void>('/api/schedule/exam/retry', { id });

export interface StudentLessonExamView {
  projectId: string;
  projectName?: string;
  sessionId?: string;
  classId: string;
  dispatchStatus: 'PENDING' | 'DISPATCHED';
  examStartAt?: string;
  examEndAt?: string;
  examStatus: 'NOT_STARTED' | 'OPEN' | 'SUBMITTED' | 'ENDED';
  attemptCount?: number;
  bestScore?: number;
  latestAnswerId?: string;
}

export interface StudentScheduleItemView {
  id: string;
  classId: string;
  className?: string;
  courseId: string;
  courseName?: string;
  teacherName?: string;
  lessonTitle?: string;
  lessonDate: string;
  dayOfWeek: number;
  startAt: string;
  endAt: string;
  location?: string;
  status: 'NORMAL' | 'CANCELLED' | 'RESCHEDULED';
  materialCount?: number;
  repoIds?: string[];
  exams?: StudentLessonExamView[];
}

export interface CourseMaterialView {
  fileId: string;
  courseId?: string;
  folderId?: string;
  originalName: string;
  fileSize?: number;
  mimeType?: string;
  url: string;
  createAt?: string;
}

export interface StudentScheduleItemDetailView extends StudentScheduleItemView {
  courseDescription?: string;
  summary?: string;
  materials: CourseMaterialView[];
  repos: { id: string; name: string; accessible?: boolean; accessMode?: RepoAccessMode; accessTip?: string }[];
}

export const getStudentScheduleWeek = (startDate: string, endDate: string) =>
  get<StudentScheduleItemView[]>('/api/schedule/student/week', { startDate, endDate });

export const getStudentScheduleItemDetail = (id: string) =>
  get<StudentScheduleItemDetailView>(`/api/schedule/student/item/${id}`);

export interface ScheduleImportRowError {
  rowNo: number;
  message: string;
}

export interface ScheduleImportResultView {
  importedCount: number;
  skippedCount: number;
  errors: ScheduleImportRowError[];
}

export const downloadScheduleImportTemplate = () =>
  download('/api/schedule/item/template', undefined, '课表导入模板.xlsx');

export const importScheduleItems = (formData: FormData) =>
  post<ScheduleImportResultView>('/api/schedule/item/import', formData);
