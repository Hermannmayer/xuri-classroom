import { can } from '../auth/permissions';
import { PERMISSION_CODES } from '../auth/permission-codes';

/**
 * 全局角色判定：所有「学员 / 老师」的分支都从这里取，避免各页各写一套。
 *
 * 关键教训：不能用 project:list、repo:list 这类业务只读权限判老师——
 * 学员角色本来就有 project:list / repo:list（要看考试与题库），会被误判成老师。
 * 门户权限（portal:teacher / portal:student）才是角色的权威标识。
 */
export function isAdminRole(authorities: string[]): boolean {
  const roles = new Set(authorities.map((role) => role.toLowerCase()));
  return roles.has('role_admin') || authorities.includes('ROLE_admin');
}

export function isTeacherRole(authorities: string[]): boolean {
  if (isAdminRole(authorities)) return true;
  const roles = new Set(authorities.map((role) => role.toLowerCase()));
  if (roles.has('role_teacher') || can(authorities, PERMISSION_CODES.portalTeacher)) return true;
  // 学员身份优先：同时挂了学员门户的，即使有部分老师只读权限也按学员呈现
  if (roles.has('role_student') || can(authorities, PERMISSION_CODES.portalStudent)) return false;
  // 兜底：老角色没配门户权限时，用「写权限」判老师（只读权限不可靠）
  return (
    can(authorities, PERMISSION_CODES.projectCreate) ||
    can(authorities, PERMISSION_CODES.projectUpdate) ||
    can(authorities, PERMISSION_CODES.classList) ||
    can(authorities, PERMISSION_CODES.scheduleList) ||
    can(authorities, PERMISSION_CODES.templateCreate)
  );
}

export function isStudentRole(authorities: string[]): boolean {
  if (isTeacherRole(authorities)) return false;
  const roles = new Set(authorities.map((role) => role.toLowerCase()));
  return (
    roles.has('role_student') ||
    can(authorities, PERMISSION_CODES.portalStudent) ||
    can(authorities, PERMISSION_CODES.projectAnswer) ||
    can(authorities, PERMISSION_CODES.exerciseList)
  );
}

/** 帮助中心的角色判定：管理员可看管理+老师文档，老师看老师，学员看学员 */
export function resolveHelpRoles(authorities: string[]): string[] {
  if (isAdminRole(authorities)) return ['admin', 'teacher'];
  if (isTeacherRole(authorities)) return ['teacher'];
  return isStudentRole(authorities) ? ['student'] : [];
}
