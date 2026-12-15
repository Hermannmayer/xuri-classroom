/**
 * 旭日云课堂（xuri-classroom v2.8.2）权限能力卡映射层
 *
 * 落盘路径建议：client/src/pages/system/permissionCapabilities.ts
 * 职责：
 *  1. 将后端 91 个原子权限码（PERMISSION_CODES）映射为「9 张教职工能力卡 + 5 个学员能力开关 + 隐式基础码 + 专家模式码」；
 *  2. 提供双向无损转换（codesToCapabilityState / capabilityStateToCodes），保留历史零散自定义码不丢失；
 *  3. 提供 5 套标准岗位模板（STANDARD_ROLE_TEMPLATES）；
 *  4. 提供与 BasicLayout.tsx 同源的实时侧边栏菜单预览（previewSidebarMenus）。
 */

import { PERMISSION_CODES } from '../../auth/permission-codes';
import { can, STUDENT_ONLY_PERMISSIONS } from '../../auth/permissions';
import { isAdminRole, isStudentRole, isTeacherRole } from '../../auth/roles';

export type RoleCategory = 'staff' | 'student';
export type DataScope = 'all' | 'assigned' | 'self';

export interface CapabilityTier {
  level: number;
  label: string;
  description: string;
  /** 该档位增量引入的原子权限码（实际生效为 1..level 的并集） */
  codes: readonly string[];
}

export interface CapabilityCardDef {
  id: string;
  title: string;
  summary: string;
  /** 是否在 L2+ 自动推导 org:list 与 user:select */
  needsOrgSelectFromLevel?: number;
  /** 是否在达到某档位时自动授予 portal:admin */
  grantsAdminPortalFromLevel?: number;
  tiers: readonly CapabilityTier[];
}

export interface StudentSwitchDef {
  id: string;
  title: string;
  summary: string;
  defaultEnabled: boolean;
  codes: readonly string[];
}

/** 隐式自动推导基础码（共 5 个，不直接暴露给普通能力卡界面） */
export const IMPLICIT_BASE_CODES = new Set<string>([
  PERMISSION_CODES.portalTeacher,
  PERMISSION_CODES.portalStudent,
  PERMISSION_CODES.portalAdmin,
  PERMISSION_CODES.orgList,
  PERMISSION_CODES.userSelect,
]);

/** 专家模式专属码（共 9 个字典维护码，收纳在高级抽屉中） */
export const EXPERT_ONLY_CODES: readonly string[] = [
  PERMISSION_CODES.systemDictList,
  PERMISSION_CODES.systemDictCreate,
  PERMISSION_CODES.systemDictUpdate,
  PERMISSION_CODES.systemDictDelete,
  PERMISSION_CODES.systemDictItemList,
  PERMISSION_CODES.systemDictItemCreate,
  PERMISSION_CODES.systemDictItemUpdate,
  PERMISSION_CODES.systemDictItemImport,
  PERMISSION_CODES.systemDictItemDelete,
];

/** 教职工 9 张业务能力卡（合计覆盖 72 个非重叠教职工业务码） */
export const STAFF_CAPABILITY_CARDS: readonly CapabilityCardDef[] = [
  {
    id: 'exam',
    title: '考试与问卷',
    summary: '出卷、发布考试/问卷、查看统计报告与模板库',
    needsOrgSelectFromLevel: 2,
    tiers: [
      { level: 0, label: '关闭', description: '不可访问试卷与问卷', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '查看试卷/问卷列表、详情与统计报告',
        codes: [
          PERMISSION_CODES.projectList,
          PERMISSION_CODES.projectDetail,
          PERMISSION_CODES.projectReport,
        ],
      },
      {
        level: 2,
        label: '出卷与发布',
        description: '新建/编辑/发布试卷、添加协作者、管理模板',
        codes: [
          PERMISSION_CODES.projectCreate,
          PERMISSION_CODES.projectUpdate,
          PERMISSION_CODES.projectPublish,
          PERMISSION_CODES.projectPartner,
          PERMISSION_CODES.templateList,
          PERMISSION_CODES.templateCreate,
          PERMISSION_CODES.templateUpdate,
          PERMISSION_CODES.templateImport,
        ],
      },
      {
        level: 3,
        label: '完全管理',
        description: '含删除试卷与删除模板的高危操作',
        codes: [PERMISSION_CODES.projectDelete, PERMISSION_CODES.templateDelete],
      },
    ],
  },
  {
    id: 'answer',
    title: '答卷与阅卷',
    summary: '批改主观题、查看/导出成绩与答卷回收站',
    tiers: [
      { level: 0, label: '关闭', description: '不可查看答卷数据', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '查看答卷列表与单份答卷详情',
        codes: [PERMISSION_CODES.answerList, PERMISSION_CODES.answerDetail],
      },
      {
        level: 2,
        label: '阅卷与导出',
        description: '批改评分、修改/录入答卷、导出成绩与上传附件',
        codes: [
          PERMISSION_CODES.answerGrade,
          PERMISSION_CODES.answerExport,
          PERMISSION_CODES.answerUpload,
          PERMISSION_CODES.answerCreate,
          PERMISSION_CODES.answerUpdate,
        ],
      },
      {
        level: 3,
        label: '完全管理',
        description: '含删除答卷与回收站恢复',
        codes: [PERMISSION_CODES.answerDelete, PERMISSION_CODES.answerRestore],
      },
    ],
  },
  {
    id: 'repo',
    title: '题库与命题',
    summary: '维护题库、导入导出试题及题库跨人授权',
    tiers: [
      { level: 0, label: '关闭', description: '不可访问题库中心', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '浏览题库内容与答题统计报表',
        codes: [
          PERMISSION_CODES.repoList,
          PERMISSION_CODES.repoDetail,
          PERMISSION_CODES.repoReport,
        ],
      },
      {
        level: 2,
        label: '命题与导出',
        description: '新建/编辑题库与题目、导出题库',
        codes: [
          PERMISSION_CODES.repoCreate,
          PERMISSION_CODES.repoUpdate,
          PERMISSION_CODES.repoExport,
        ],
      },
      {
        level: 3,
        label: '完全管理',
        description: '含删除题库及将题库授权给他人',
        codes: [PERMISSION_CODES.repoDelete, PERMISSION_CODES.repoGrant],
      },
    ],
  },
  {
    id: 'class',
    title: '班级与教务',
    summary: '管理班级名单、入班审批、成员调班与班级授权',
    needsOrgSelectFromLevel: 2,
    tiers: [
      { level: 0, label: '关闭', description: '不可访问班级管理', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '查看班级列表与班级详情',
        codes: [PERMISSION_CODES.classList, PERMISSION_CODES.classDetail],
      },
      {
        level: 2,
        label: '日常教务',
        description: '新增/修改班级成员、审批入班、指派成员与开放注册',
        codes: [
          PERMISSION_CODES.classMemberCreate,
          PERMISSION_CODES.classMemberUpdate,
          PERMISSION_CODES.classMemberApprove,
          PERMISSION_CODES.classMemberAssign,
          PERMISSION_CODES.classRegister,
        ],
      },
      {
        level: 3,
        label: '完全管理',
        description: '含移出班级成员及将班级授权给其他老师',
        codes: [PERMISSION_CODES.classMemberDelete, PERMISSION_CODES.classGrant],
      },
    ],
  },
  {
    id: 'file',
    title: '资料与课件空间',
    summary: '上传课件、目录整理、资料分享与全局文件治理',
    tiers: [
      { level: 0, label: '关闭', description: '不可访问文件空间', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '浏览文件列表、预览详情与课程资料',
        codes: [
          PERMISSION_CODES.fileList,
          PERMISSION_CODES.fileDetail,
          PERMISSION_CODES.courseResourceRead,
        ],
      },
      {
        level: 2,
        label: '上传与分享',
        description: '上传/导入资料、新建文件夹与对外分享',
        codes: [
          PERMISSION_CODES.fileUpload,
          PERMISSION_CODES.fileImport,
          PERMISSION_CODES.fileFolder,
          PERMISSION_CODES.fileShare,
        ],
      },
      {
        level: 3,
        label: '完全管理',
        description: '含全局文件治理、删除与回收站恢复',
        codes: [
          PERMISSION_CODES.fileManage,
          PERMISSION_CODES.fileDelete,
          PERMISSION_CODES.fileRestore,
        ],
      },
    ],
  },
  {
    id: 'notice',
    title: '公告与通知',
    summary: '查看通知、发布班级公告或全站系统公告',
    tiers: [
      { level: 0, label: '关闭', description: '无公告管理入口', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '查看系统与班级公告',
        codes: [PERMISSION_CODES.noticeList],
      },
      {
        level: 2,
        label: '班级公告',
        description: '发布与管理所属班级的公告',
        codes: [PERMISSION_CODES.noticeManageClass],
      },
      {
        level: 3,
        label: '全站公告',
        description: '发布与管理面向全站的公告',
        codes: [PERMISSION_CODES.noticeManageSystem],
      },
    ],
  },
  {
    id: 'ai',
    title: 'AI 助教与智能工具',
    summary: '使用 AI 组卷、智能阅卷建议与课堂助教',
    tiers: [
      { level: 0, label: '关闭', description: '隐藏 AI 助手入口', codes: [] },
      {
        level: 1,
        label: '开启',
        description: '允许使用平台已配置的 AI 能力',
        codes: [PERMISSION_CODES.aiUse],
      },
    ],
  },
  {
    id: 'userOrg',
    title: '用户与组织管理',
    summary: '维护师生账号、批量导入与部门/年级架构',
    needsOrgSelectFromLevel: 1,
    grantsAdminPortalFromLevel: 2,
    tiers: [
      { level: 0, label: '关闭', description: '不可访问用户与组织管理', codes: [] },
      {
        level: 1,
        label: '仅查看',
        description: '查看用户列表与组织架构树',
        codes: [PERMISSION_CODES.systemUserList, PERMISSION_CODES.systemDeptList],
      },
      {
        level: 2,
        label: '学员建档',
        description: '新建学员账号、批量导入与基础资料维护',
        codes: [
          PERMISSION_CODES.systemUserCreateStudent,
          PERMISSION_CODES.userUpdate,
          PERMISSION_CODES.userImport,
        ],
      },
      {
        level: 3,
        label: '完整人事',
        description: '新建教师/任意账号、删改用户与调整部门架构',
        codes: [
          PERMISSION_CODES.systemUserCreate,
          PERMISSION_CODES.systemUserCreateTeacher,
          PERMISSION_CODES.systemUserUpdate,
          PERMISSION_CODES.systemUserDelete,
          PERMISSION_CODES.systemDeptCreate,
          PERMISSION_CODES.systemDeptUpdate,
          PERMISSION_CODES.systemDeptDelete,
        ],
      },
    ],
  },
  {
    id: 'systemSecurity',
    title: '系统与安全管理',
    summary: '角色权限配置、系统设置、内容防泄密与审计日志',
    grantsAdminPortalFromLevel: 1,
    tiers: [
      { level: 0, label: '关闭', description: '不可访问系统设置与权限管理', codes: [] },
      {
        level: 1,
        label: '审计只读',
        description: '查看角色列表与系统操作审计日志',
        codes: [PERMISSION_CODES.systemRoleList, PERMISSION_CODES.systemLogList],
      },
      {
        level: 2,
        label: '站点配置',
        description: '修改站点设置、第三方登录与内容防复制保护',
        codes: [PERMISSION_CODES.systemSettingUpdate, PERMISSION_CODES.contentProtect],
      },
      {
        level: 3,
        label: '权限治理',
        description: '新建、编辑与删除角色权限（高危）',
        codes: [
          PERMISSION_CODES.systemRoleCreate,
          PERMISSION_CODES.systemRoleUpdate,
          PERMISSION_CODES.systemRoleDelete,
        ],
      },
    ],
  },
  {
    id: 'schedule',
    title: '排课与课表',
    summary: '管理课程目录、班级课表排课、指派授课老师与定时自动发卷',
    tiers: [
      {
        level: 0,
        label: '关闭',
        description: '不能查看或管理课程表',
        codes: [],
      },
      {
        level: 1,
        label: '查看课表',
        description: '查看课程列表与班级课程表',
        codes: [PERMISSION_CODES.courseList, PERMISSION_CODES.scheduleList],
      },
      {
        level: 2,
        label: '排课与发卷',
        description: '编辑课次安排与绑定定时自动发卷',
        codes: [
          PERMISSION_CODES.courseList,
          PERMISSION_CODES.scheduleList,
          PERMISSION_CODES.scheduleExamDispatch,
        ],
      },
      {
        level: 3,
        label: '全面管理',
        description: '维护课程目录、排课、指派老师与定时发卷',
        codes: [
          PERMISSION_CODES.courseList,
          PERMISSION_CODES.courseManage,
          PERMISSION_CODES.scheduleList,
          PERMISSION_CODES.scheduleManage,
          PERMISSION_CODES.scheduleAssignTeacher,
          PERMISSION_CODES.scheduleExamDispatch,
        ],
      },
    ],
  },
];

/** 学员 5 个能力开关（严格隔离，绝不包含 system:* 或教师门户码） */
export const STUDENT_CAPABILITY_SWITCHES: readonly StudentSwitchDef[] = [
  {
    id: 'studentExam',
    title: '在线考试与问卷作答',
    summary: '查看分配给我的考试/问卷并提交答卷、查看个人成绩',
    defaultEnabled: true,
    codes: [
      PERMISSION_CODES.projectList,
      PERMISSION_CODES.projectDetail,
      PERMISSION_CODES.projectReport,
      PERMISSION_CODES.projectAnswer,
      PERMISSION_CODES.answerList,
      PERMISSION_CODES.answerDetail,
      PERMISSION_CODES.answerUpload,
    ],
  },
  {
    id: 'studentPractice',
    title: '题库刷题与错题练习',
    summary: '浏览开放题库、顺序/随机刷题与错题巩固',
    defaultEnabled: true,
    codes: [
      PERMISSION_CODES.repoList,
      PERMISSION_CODES.repoQuestionsRead,
      PERMISSION_CODES.repoPractice,
      PERMISSION_CODES.exerciseList,
    ],
  },
  {
    id: 'studentBook',
    title: '练习册学习',
    summary: '访问「练习册」专栏进行章节化刷题',
    defaultEnabled: true,
    codes: [PERMISSION_CODES.repoBook],
  },
  {
    id: 'studentClassResource',
    title: '查看班级与课程资料',
    summary: '查看课程表、课程资料下载与班级公告',
    defaultEnabled: true,
    codes: [
      PERMISSION_CODES.courseResourceRead,
      PERMISSION_CODES.fileList,
      PERMISSION_CODES.fileDetail,
      PERMISSION_CODES.noticeList,
      PERMISSION_CODES.scheduleStudentView,
    ],
  },
  {
    id: 'studentAi',
    title: 'AI 学习助手',
    summary: '允许学员在学习过程中向 AI 助教提问',
    defaultEnabled: false,
    codes: [PERMISSION_CODES.aiUse],
  },
];

export interface CapabilityState {
  category: RoleCategory;
  dataScope: DataScope;
  /** 教职工模式：cardId -> level (0..3) */
  staffLevels: Record<string, number>;
  /** 学员模式：switchId -> enabled */
  studentSwitches: Record<string, boolean>;
  /** 专家模式码或遗留非标准零散码（保存时无损保留） */
  extraCodes: string[];
}

export interface RoleTemplateDef {
  id: string;
  name: string;
  suggestedCode: string;
  description: string;
  state: CapabilityState;
}

/** 5 套标准岗位模板（覆盖 90% 日常建角场景） */
export const STANDARD_ROLE_TEMPLATES: readonly RoleTemplateDef[] = [
  {
    id: 'academic_director',
    name: '教务主任',
    suggestedCode: 'academic_director',
    description: '统筹全校教学、班级、题库与学员建档，不含底层系统安全删改',
    state: {
      category: 'staff',
      dataScope: 'all',
      staffLevels: {
        exam: 3,
        answer: 2,
        repo: 3,
        class: 3,
        schedule: 3,
        file: 2,
        notice: 3,
        ai: 1,
        userOrg: 2,
        systemSecurity: 1,
      },
      studentSwitches: {},
      extraCodes: [],
    },
  },
  {
    id: 'teacher',
    name: '任课教师',
    suggestedCode: 'teacher_custom',
    description: '出卷、阅卷、题库命题、所带班级日常教务与课件分享',
    state: {
      category: 'staff',
      dataScope: 'assigned',
      staffLevels: {
        exam: 2,
        answer: 2,
        repo: 2,
        class: 2,
        schedule: 2,
        file: 2,
        notice: 2,
        ai: 1,
        userOrg: 0,
        systemSecurity: 0,
      },
      studentSwitches: {},
      extraCodes: [],
    },
  },
  {
    id: 'ta_grader',
    name: '助教 / 阅卷员',
    suggestedCode: 'ta_grader',
    description: '专注批改答卷、查看试卷与协助班级查看，不能删改试卷与题库',
    state: {
      category: 'staff',
      dataScope: 'assigned',
      staffLevels: {
        exam: 1,
        answer: 2,
        repo: 1,
        class: 1,
        schedule: 1,
        file: 1,
        notice: 1,
        ai: 1,
        userOrg: 0,
        systemSecurity: 0,
      },
      studentSwitches: {},
      extraCodes: [],
    },
  },
  {
    id: 'question_editor',
    name: '题库命题专员',
    suggestedCode: 'question_editor',
    description: '专注题库建设、试题导入导出与参考资料整理',
    state: {
      category: 'staff',
      dataScope: 'assigned',
      staffLevels: {
        exam: 0,
        answer: 0,
        repo: 2,
        class: 0,
        schedule: 0,
        file: 2,
        notice: 1,
        ai: 1,
        userOrg: 0,
        systemSecurity: 0,
      },
      studentSwitches: {},
      extraCodes: [],
    },
  },
  {
    id: 'student_standard',
    name: '标准学员',
    suggestedCode: 'student_custom',
    description: '在线考试、题库刷题、练习册与课程资料查看',
    state: {
      category: 'student',
      dataScope: 'self',
      staffLevels: {},
      studentSwitches: {
        studentExam: true,
        studentPractice: true,
        studentBook: true,
        studentClassResource: true,
        studentAi: false,
      },
      extraCodes: [],
    },
  },
];

/** 获取某张教职工能力卡在指定档位下的累计权限码 */
export function getStaffCardCodesAtLevel(card: CapabilityCardDef, level: number): string[] {
  const result: string[] = [];
  for (const tier of card.tiers) {
    if (tier.level > 0 && tier.level <= level) {
      result.push(...tier.codes);
    }
  }
  return result;
}

/** 推断角色类别（阶段二优先读取后端 role.roleCategory，阶段一做启发式识别） */
export function inferRoleCategory(
  authorities: readonly string[],
  roleCode?: string,
  explicitCategory?: RoleCategory,
): RoleCategory {
  if (explicitCategory) return explicitCategory;
  if (roleCode === 'student' || roleCode === 'xueyuan') return 'student';
  if (roleCode === 'admin' || roleCode === 'teacher') return 'staff';
  const set = new Set(authorities);
  if (set.has(PERMISSION_CODES.portalStudent) && !set.has(PERMISSION_CODES.portalTeacher)) {
    return 'student';
  }
  const hasStudentOnly = authorities.some((c) => STUDENT_ONLY_PERMISSIONS.has(c));
  const hasSystemOrTeacher = authorities.some(
    (c) => c.startsWith('system:') || c === PERMISSION_CODES.portalTeacher || c === PERMISSION_CODES.portalAdmin,
  );
  if (hasStudentOnly && !hasSystemOrTeacher) return 'student';
  return 'staff';
}

/**
 * 反向解析：后端扁平 authorities -> 能力卡可视化状态（无损保留 extraCodes）
 */
export function codesToCapabilityState(
  authorities: readonly string[],
  options?: { roleCode?: string; roleCategory?: RoleCategory; dataScope?: DataScope },
): CapabilityState {
  const codeSet = new Set(authorities);
  const category = inferRoleCategory(authorities, options?.roleCode, options?.roleCategory);
  const dataScope: DataScope =
    options?.dataScope ??
    (options?.roleCode === 'admin' ? 'all' : category === 'student' ? 'self' : 'assigned');

  const covered = new Set<string>();
  const staffLevels: Record<string, number> = {};
  const studentSwitches: Record<string, boolean> = {};

  if (category === 'staff') {
    for (const card of STAFF_CAPABILITY_CARDS) {
      let matchedLevel = 0;
      for (const tier of card.tiers) {
        if (tier.level === 0) continue;
        const cumulative = getStaffCardCodesAtLevel(card, tier.level);
        if (cumulative.length > 0 && cumulative.every((c) => codeSet.has(c))) {
          matchedLevel = tier.level;
        }
      }
      staffLevels[card.id] = matchedLevel;
      for (const c of getStaffCardCodesAtLevel(card, matchedLevel)) {
        covered.add(c);
      }
    }
  } else {
    for (const sw of STUDENT_CAPABILITY_SWITCHES) {
      const enabled = sw.codes.every((c) => codeSet.has(c));
      studentSwitches[sw.id] = enabled;
      if (enabled) {
        for (const c of sw.codes) covered.add(c);
      }
    }
  }

  // 隐式基础码由正向推导维护，不放入 extraCodes
  const extraCodes = authorities.filter((c) => !covered.has(c) && !IMPLICIT_BASE_CODES.has(c));

  return { category, dataScope, staffLevels, studentSwitches, extraCodes };
}

/**
 * 正向展开：能力卡状态 -> 提交给 POST /api/system/role/update 的扁平 authorities 数组
 */
export function capabilityStateToCodes(state: CapabilityState): string[] {
  const out = new Set<string>();

  if (state.category === 'staff') {
    out.add(PERMISSION_CODES.portalTeacher);
    let needsOrgSelect = false;
    let grantsAdminPortal = false;

    for (const card of STAFF_CAPABILITY_CARDS) {
      const level = state.staffLevels[card.id] ?? 0;
      if (level <= 0) continue;
      for (const c of getStaffCardCodesAtLevel(card, level)) {
        out.add(c);
      }
      if (card.needsOrgSelectFromLevel && level >= card.needsOrgSelectFromLevel) {
        needsOrgSelect = true;
      }
      if (card.grantsAdminPortalFromLevel && level >= card.grantsAdminPortalFromLevel) {
        grantsAdminPortal = true;
      }
    }

    if (needsOrgSelect) {
      out.add(PERMISSION_CODES.orgList);
      out.add(PERMISSION_CODES.userSelect);
    }
    if (grantsAdminPortal) {
      out.add(PERMISSION_CODES.portalAdmin);
    }

    for (const c of state.extraCodes) {
      // 教职工角色不混入学员专属码
      if (!STUDENT_ONLY_PERMISSIONS.has(c)) {
        out.add(c);
      }
    }
  } else {
    out.add(PERMISSION_CODES.portalStudent);
    for (const sw of STUDENT_CAPABILITY_SWITCHES) {
      if (state.studentSwitches[sw.id]) {
        for (const c of sw.codes) out.add(c);
      }
    }
    for (const c of state.extraCodes) {
      // 学员角色强隔离：严禁混入 system:* 与教职工/管理员门户码
      if (
        !c.startsWith('system:') &&
        c !== PERMISSION_CODES.portalTeacher &&
        c !== PERMISSION_CODES.portalAdmin
      ) {
        out.add(c);
      }
    }
  }

  return Array.from(out).sort();
}

export interface PreviewMenuItem {
  key: string;
  label: string;
  children?: PreviewMenuItem[];
}

/**
 * 实时侧边栏菜单预览（与修复后的 BasicLayout.tsx 规则完全同源）
 */
export function previewSidebarMenus(
  authorities: readonly string[],
  roleCode?: string,
): PreviewMenuItem[] {
  const simulated = roleCode === 'admin' ? ['ROLE_admin', ...authorities] : [...authorities];
  const isAdmin = isAdminRole(simulated);
  const allow = (perm: string) => can(simulated, perm);
  const canTeach = isTeacherRole(simulated);
  const studentOnly = isStudentRole(simulated);

  const menu: PreviewMenuItem[] = [{ key: '/home', label: '首页' }];

  if (canTeach) {
    const teachingChildren: PreviewMenuItem[] = [];
    if (allow(PERMISSION_CODES.projectList)) {
      teachingChildren.push({ key: '/teaching/exam', label: '试卷' });
    }
    if (allow(PERMISSION_CODES.scheduleList)) {
      teachingChildren.push({ key: '/teaching/schedule', label: '课程表' });
    }
    if (allow(PERMISSION_CODES.classList)) {
      teachingChildren.push({ key: '/teaching/classes', label: '班级' });
    }
    if (teachingChildren.length > 0) {
      menu.push({ key: '/teaching', label: '教学', children: teachingChildren });
    }
  }

  if (allow(PERMISSION_CODES.projectList) && !studentOnly) {
    menu.push({ key: '/survey/list', label: '问卷' });
  }

  if (!canTeach && !isAdmin && allow(PERMISSION_CODES.portalStudent)) {
    menu.push({ key: '/tasks', label: '我的任务' });
  }

  if (allow(PERMISSION_CODES.repoList)) {
    menu.push({ key: '/repo/index', label: '题库中心' });
  }

  if (allow(PERMISSION_CODES.repoBook)) {
    menu.push({ key: '/repo/book', label: '练习册' });
  }

  if (allow(PERMISSION_CODES.fileList) && !studentOnly) {
    menu.push({ key: '/file', label: '文件' });
  }

  const systemChildren: PreviewMenuItem[] = [];
  if (
    allow(PERMISSION_CODES.systemUserList) ||
    allow(PERMISSION_CODES.systemRoleList) ||
    allow(PERMISSION_CODES.systemDeptList)
  ) {
    systemChildren.push({ key: '/system/access', label: '用户与权限' });
  }
  if (allow(PERMISSION_CODES.systemSettingUpdate)) {
    systemChildren.push({ key: '/system/setting', label: '系统设置' });
  }
  if (allow(PERMISSION_CODES.noticeManageSystem) || allow(PERMISSION_CODES.noticeManageClass)) {
    systemChildren.push({ key: '/system/notice', label: '公告管理' });
  }
  if (allow(PERMISSION_CODES.systemLogList)) {
    systemChildren.push({ key: '/system/audit', label: '操作日志' });
  }
  if (systemChildren.length > 0) {
    menu.push({ key: '/system', label: '系统管理', children: systemChildren });
  }

  if (allow(PERMISSION_CODES.aiUse)) {
    menu.push({ key: '#ai-assistant', label: 'AI 助教（右下角悬浮入口）' });
  }

  return menu;
}
