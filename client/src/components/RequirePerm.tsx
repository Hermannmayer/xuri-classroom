import { useEffect, useState, type ReactNode } from 'react';
import { Button, Result, Space, Spin } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { can, loadAuthorities } from '../auth/permissions';
import { PERMISSION_CODES, STUDENT_ONLY_PERMISSIONS } from '../auth/permission-codes';
import { isStudentRole, isTeacherRole } from '../auth/roles';

/** 页面级权限守卫：按角色与页面归属给出无歧义的访问说明，而不是笼统的 403 */
export default function RequirePerm({
  perm,
  requireTeacher = false,
  children,
}: {
  perm: string | string[];
  requireTeacher?: boolean;
  children: ReactNode;
}) {
  const perms = Array.isArray(perm) ? perm : [perm];
  const permKey = perms.join('|');
  const [state, setState] = useState<'loading' | 'ok' | 'denied'>('loading');
  const [authorities, setAuthorities] = useState<string[]>([]);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    let alive = true;
    void loadAuthorities().then((loaded) => {
      if (!alive) return;
      setAuthorities(loaded);
      const allowed =
        perms.some((item) => can(loaded, item)) &&
        (!requireTeacher || isTeacherRole(loaded));
      setState(allowed ? 'ok' : 'denied');
    });
    return () => {
      alive = false;
    };
  }, [permKey, requireTeacher]);

  if (state === 'loading') {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  if (state === 'denied') {
    const isAdmin =
      can(authorities, PERMISSION_CODES.portalAdmin) ||
      authorities.includes('role_admin') ||
      authorities.includes('admin');
    const isTeacher = isTeacherRole(authorities);
    const isStudent = isStudentRole(authorities);
    const isStudentOnlyPage =
      perms.length > 0 && perms.every((p) => STUDENT_ONLY_PERMISSIONS.includes(p));
    const isSystemAdminPage =
      perms.length > 0 &&
      perms.every((p) => p.startsWith('system:') || p === PERMISSION_CODES.noticeManageSystem);
    const isRepoOrExercise = pathname.includes('/repo') || pathname.includes('/exercise');

    if (isStudentOnlyPage && (isAdmin || isTeacher)) {
      return (
        <Result
          status="info"
          title="该页面仅面向学员端开放"
          subTitle={
            isAdmin
              ? '当前为管理员账号，系统默认关闭学员端练习、错题本与答题视图，避免测试作答混入学员学情数据。如需查看或维护题目请前往「题库管理」，如需体验学员视角请使用学员账号登录。'
              : '当前为教师账号，系统默认关闭学员端练习与答题页面，以隔离教学管理与学员作答数据。如需查看或编辑题目请前往「题库管理」。'
          }
          extra={
            <Space>
              {isRepoOrExercise ? (
                <Button type="primary" onClick={() => navigate('/repo/index')}>
                  前往题库管理
                </Button>
              ) : null}
              <Button type={isRepoOrExercise ? 'default' : 'primary'} onClick={() => navigate('/home')}>
                回首页
              </Button>
            </Space>
          }
        />
      );
    }

    if (isStudent) {
      return (
        <Result
          status="403"
          title="该页面仅面向教师与管理员开放"
          subTitle="当前为学员账号，系统默认关闭教学管理、题库编辑与系统配置功能。请返回学习中心继续学习。"
          extra={
            <Button type="primary" onClick={() => navigate('/home')}>
              回首页
            </Button>
          }
        />
      );
    }

    if (isSystemAdminPage && isTeacher && !isAdmin) {
      return (
        <Result
          status="403"
          title="该页面仅限系统管理员访问"
          subTitle="当前教师账号默认仅开放已分配班级、课程与考试的管理功能，不含系统级配置与账号管理权限。"
          extra={
            <Button type="primary" onClick={() => navigate('/home')}>
              回首页
            </Button>
          }
        />
      );
    }

    return (
      <Result
        status="403"
        title="暂未开放此页面"
        subTitle={
          isAdmin
            ? '当前功能未在当前站点授权或模块配置中启用。'
            : '当前账号尚未开通此页面的访问权限，如需开通请联系系统管理员。'
        }
        extra={
          <Button type="primary" onClick={() => navigate('/home')}>
            回首页
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
}
