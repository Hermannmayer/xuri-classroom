import { isAdminRole, isStudentRole, isTeacherRole } from '../auth/roles';

/** 帮助中心的角色判定：管理员可看管理+老师文档，老师看老师，学员看学员 */
export function resolveHelpRoles(authorities: string[]): string[] {
  if (isAdminRole(authorities)) return ['admin', 'teacher'];
  if (isTeacherRole(authorities)) return ['teacher'];
  return isStudentRole(authorities) ? ['student'] : [];
}
