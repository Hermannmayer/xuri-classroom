import { useEffect, useState, type ReactNode } from 'react';
import { Button, Result, Spin } from 'antd';
import { useNavigate } from 'react-router-dom';
import { can, loadAuthorities } from '../auth/permissions';
import { isTeacherRole } from '../auth/roles';

/** 页面级权限守卫：没有权限直接给 403，而不是让用户进去看一堆 403 toast */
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
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    void loadAuthorities().then((authorities) => {
      if (!alive) return;
      const allowed =
        perms.some((item) => can(authorities, item)) &&
        (!requireTeacher || isTeacherRole(authorities));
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
    return (
      <Result
        status="403"
        title="没有访问权限"
        subTitle="当前账号暂无访问此页面的权限，如需开通请联系管理员。"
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
