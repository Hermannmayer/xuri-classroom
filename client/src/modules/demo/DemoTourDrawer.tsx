import { useState } from 'react';
import { Button, Drawer, Tag, Tooltip } from 'antd';
import { CompassOutlined, RightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useDemoMode } from './useDemoMode';
import type { DemoRoleKey } from './DemoContext';

interface TourStep {
  title: string;
  desc: string;
  path: string;
}

const TOUR_STEPS: Record<DemoRoleKey, TourStep[]> = {
  admin: [
    { title: '数据大屏总览', desc: '查看全站班级、考试场次、参与率与近期学习动态', path: '/home' },
    { title: '班级与学员管理', desc: '体验新建测试学员、编辑与分班，内置账号受只读保护', path: '/system/access?tab=user' },
    { title: '题库与试卷中心', desc: '浏览职培题库结构、导入与组卷流程', path: '/repo/index' },
    { title: '防拷贝与水印配置', desc: '查看全站动态水印与防复制策略配置界面', path: '/system/setting?tab=basic' },
  ],
  teacher: [
    { title: '教学工作台与阅卷', desc: '直达待批改答卷与班级考核进度', path: '/teaching' },
    { title: '班级排课表', desc: '按周查看排课、绑定考试任务与批量导入排课', path: '/teaching/schedule' },
    { title: '试卷与 AI 辅助', desc: '体验 AI 改题、主观题批改建议与考情总结（沙盒模拟）', path: '/survey/list' },
  ],
  student: [
    { title: '随堂测验与任务', desc: '查看待完成测评与练习试卷，立即开始答题', path: '/tasks' },
    { title: '题库专项刷题', desc: '按章节与题型刷题，实时查看解析', path: '/exercise' },
    { title: '个人错题本巩固', desc: '集中复盘历史错题并进入错题专项重练', path: '/repo/book' },
  ],
};

function resolveRole(userId?: string, authorities?: string[]): DemoRoleKey {
  if (userId === 'demo_admin_id' || userId === '1457995481966747649') return 'admin';
  if (userId === 'demo_teacher_id') return 'teacher';
  if (userId === 'demo_student_id') return 'student';
  if (authorities?.includes('ROLE_admin') || authorities?.includes('system:role:list')) return 'admin';
  if (authorities?.includes('project:list')) return 'teacher';
  return 'student';
}

const ROLE_TITLE: Record<DemoRoleKey, string> = {
  admin: '管理员体验路线',
  teacher: '讲师体验路线',
  student: '学员体验路线',
};

export default function DemoTourDrawer({ currentUserId, authorities }: { currentUserId?: string; authorities?: string[] }) {
  const { isDemo } = useDemoMode();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  if (!isDemo) return null;

  const role = resolveRole(currentUserId, authorities);
  const steps = TOUR_STEPS[role];

  return (
    <>
      <Tooltip title="3 分钟体验导览" placement="left">
        <Button
          type="primary"
          shape="circle"
          size="large"
          icon={<CompassOutlined />}
          aria-label="3 分钟体验导览"
          onClick={() => setOpen(true)}
          style={{
            position: 'fixed',
            right: 20,
            bottom: 84,
            zIndex: 990,
            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18)',
          }}
        />
      </Tooltip>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>3 分钟体验导览</span>
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              {ROLE_TITLE[role]}
            </Tag>
          </div>
        }
        width={340}
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 14, lineHeight: 1.7 }}>
          点击下方任一卡片即可直达核心页面，也可以在顶栏随时切换管理员 / 讲师 / 学员身份体验不同视角。
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {steps.map((step, index) => (
            <button
              key={step.path}
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(step.path);
              }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '10px 12px',
                border: '1px solid var(--bp-line)',
                borderRadius: 6,
                background: 'var(--bp-panel)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--bp-text)' }}>
                  {index + 1}. {step.title}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--bp-text-soft)', marginTop: 3, lineHeight: 1.55 }}>
                  {step.desc}
                </div>
              </div>
              <RightOutlined style={{ color: 'var(--bp-text-soft)', flex: '0 0 auto' }} />
            </button>
          ))}
        </div>
      </Drawer>
    </>
  );
}
