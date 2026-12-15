import { useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { Empty, Tabs } from 'antd';
import { Navigate, useSearchParams } from 'react-router-dom';
import { can, loadAuthorities } from '../../auth/permissions';
import ProjectList from '../../features/project/ProjectListView';
import ExerciseList from '../../features/exercise/ExerciseListView';
import MyReport from './MyReport';
import StudentSchedule from './StudentSchedule';
import { PERMISSION_CODES } from '../../auth/permission-codes';

/** 我的任务：纯学员视角统一收敛课表、考试、问卷、练习与成绩 */
export default function TaskCenter() {
  const [params, setParams] = useSearchParams();
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void loadAuthorities().then((list) => {
      setAuthorities(list ?? []);
      setReady(true);
    });
  }, []);

  const teachingView = can(authorities, PERMISSION_CODES.portalTeacher) && can(authorities, PERMISSION_CODES.projectReport);
  if (teachingView || can(authorities, PERMISSION_CODES.portalAdmin)) {
    return <Navigate to="/teaching/exam" replace />;
  }
  const canSchedule = can(authorities, PERMISSION_CODES.scheduleStudentView);
  const canExam = can(authorities, PERMISSION_CODES.projectList);
  const canPractice = can(authorities, PERMISSION_CODES.exerciseList);
  const canReport = can(authorities, PERMISSION_CODES.projectReport);

  const items = useMemo(() => {
    const tabs: { key: string; label: string; children: JSX.Element }[] = [];
    if (canSchedule) {
      tabs.push({ key: 'schedule', label: '我的课表', children: <StudentSchedule /> });
    }
    if (canExam) {
      tabs.push({ key: 'exam', label: '考试', children: <ProjectList mode="exam" embedded /> });
      tabs.push({ key: 'survey', label: '问卷', children: <ProjectList mode="survey" embedded /> });
    }
    if (canPractice) {
      tabs.push({ key: 'practice', label: '练习记录', children: <ExerciseList /> });
    }
    if (canReport) {
      tabs.push({ key: 'report', label: '我的成绩', children: <MyReport /> });
    }
    return tabs;
  }, [canSchedule, canExam, canPractice, canReport]);

  if (!ready) {
    return <div style={{ padding: 40, textAlign: 'center', color: 'var(--bp-text-soft)' }}>加载中…</div>;
  }

  if (items.length === 0) {
    return <Empty description="当前账号没有任何考试或练习权限，请联系管理员分配角色" />;
  }

  const wanted = params.get('tab');
  const active = items.some((item) => item.key === wanted) ? (wanted as string) : items[0].key;

  return (
    <div>
      <Tabs
        activeKey={active}
        onChange={(key) => setParams({ tab: key }, { replace: true })}
        items={items}
        destroyOnHidden={false}
      />
    </div>
  );
}
