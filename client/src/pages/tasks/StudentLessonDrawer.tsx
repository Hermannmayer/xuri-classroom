// 学员课次学习抽屉组件（课件资料预览、配套题库练习、随堂考试入口）。
import { useEffect, useState } from 'react';
import { Button, Card, Divider, Drawer, Empty, List, Space, Spin, Tag , Tooltip } from 'antd';
import { BookOutlined, CheckCircleOutlined, ClockCircleOutlined, FileTextOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import {
  getStudentScheduleItemDetail,
  type StudentScheduleItemDetailView,
} from '../../api/schedule';
import { formatHm } from '../../utils/scheduleDateUtils';

interface Props {
  open: boolean;
  itemId?: string;
  isMobile: boolean;
  onClose: () => void;
}

export default function StudentLessonDrawer({ open, itemId, isMobile, onClose }: Props) {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<StudentScheduleItemDetailView | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !itemId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    void getStudentScheduleItemDetail(itemId)
      .then(setDetail)
      .finally(() => setLoading(false));
  }, [open, itemId]);

  return (
    <Drawer
      title={detail ? detail.courseName || '课次学习' : '课次学习'}
      open={open}
      onClose={onClose}
      width={isMobile ? '100%' : 540}
      destroyOnClose
    >
      <Spin spinning={loading}>
        {!detail ? (
          <Empty description="暂无课次信息" />
        ) : (
          <div>
            <Space wrap style={{ marginBottom: 8 }}>
              {detail.className ? <Tag color="blue">{detail.className}</Tag> : null}
              <Tag color={detail.status === 'CANCELLED' ? 'default' : 'green'}>
                {detail.status === 'CANCELLED' ? '已停课' : '正常'}
              </Tag>
            </Space>
            <div style={{ fontSize: 13, color: 'var(--bp-text-soft)', marginBottom: 6 }}>
              {detail.lessonDate} {formatHm(detail.startAt)} - {formatHm(detail.endAt)}
              {detail.teacherName ? ` · 授课：${detail.teacherName}` : ''}
              {detail.location ? ` · ${detail.location}` : ''}
            </div>
            {detail.lessonTitle ? <div style={{ fontWeight: 600, marginBottom: 4 }}>{detail.lessonTitle}</div> : null}
            {detail.summary || detail.courseDescription ? (
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
                {detail.summary || detail.courseDescription}
              </div>
            ) : null}

            <Divider titlePlacement="left" style={{ margin: '12px 0' }}>
              <FileTextOutlined /> 本节课件资料 ({detail.materials?.length || 0})
            </Divider>
            {detail.materials?.length ? (
              <List
                size="small"
                dataSource={detail.materials}
                renderItem={(m) => (
                  <List.Item
                    actions={[
                      <Button
                        key="preview"
                        type="link"
                        size="small"
                        onClick={() => window.open(m.url, '_blank', 'noopener')}
                      >
                        在线预览
                      </Button>,
                    ]}
                  >
                    <List.Item.Meta title={m.originalName} />
                  </List.Item>
                )}
              />
            ) : (
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>暂无课件资料</div>
            )}

            <Divider titlePlacement="left" style={{ margin: '12px 0' }}>
              <BookOutlined /> 配套题库练习 ({detail.repos?.length || 0})
            </Divider>
            {detail.repos?.length ? (
              <Space wrap style={{ marginBottom: 12 }}>
                {detail.repos.map((r) => {
                  const canPractice = r.accessible !== false;
                  return (
                    <Tooltip key={r.id} title={r.accessTip || (canPractice ? '点击进入练习' : '当前不在开放时间')}>
                      <Button
                        icon={<PlayCircleOutlined />}
                        disabled={!canPractice}
                        onClick={() => {
                          onClose();
                          navigate(`/repo/${r.id}/practice`);
                        }}
                      >
                        {r.name} · {canPractice ? '开始练习' : (r.accessTip || '暂未开放')}
                      </Button>
                    </Tooltip>
                  );
                })}
              </Space>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>暂无配套题库</div>
            )}

            <Divider titlePlacement="left" style={{ margin: '12px 0' }}>
              <CheckCircleOutlined /> 本节随堂考试 ({detail.exams?.length || 0})
            </Divider>
            {detail.exams?.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {detail.exams.map((exam) => (
                  <Card key={`${exam.projectId}-${exam.sessionId || 'p'}`} size="small">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ fontWeight: 600 }}>{exam.projectName || '随堂考试'}</div>
                      {exam.examStatus === 'OPEN' ? (
                        <Tag color="green">进行中</Tag>
                      ) : exam.examStatus === 'SUBMITTED' ? (
                        <Tag color="blue">已交卷</Tag>
                      ) : exam.examStatus === 'ENDED' ? (
                        <Tag>已结束</Tag>
                      ) : (
                        <Tag color="orange" icon={<ClockCircleOutlined />}>
                          即将开考
                        </Tag>
                      )}
                    </div>
                    {exam.examStartAt ? (
                      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                        时间：{exam.examStartAt}
                        {exam.examEndAt ? ` ~ ${exam.examEndAt}` : ''}
                      </div>
                    ) : null}
                    <div style={{ marginTop: 10 }}>
                      {exam.examStatus === 'OPEN' && exam.dispatchStatus === 'DISPATCHED' ? (
                        <Button
                          type="primary"
                          onClick={() => {
                            onClose();
                            navigate(`/s/${exam.projectId}?classId=${exam.classId}`);
                          }}
                        >
                          立即参加考试
                        </Button>
                      ) : exam.examStatus === 'SUBMITTED' ? (
                        <Space>
                          {exam.bestScore !== undefined && exam.bestScore !== null ? (
                            <Tag color="geekblue">得分：{exam.bestScore}</Tag>
                          ) : null}
                          <Button
                            onClick={() => {
                              onClose();
                              navigate('/tasks?tab=report');
                            }}
                          >
                            查看成绩与解析
                          </Button>
                        </Space>
                      ) : (
                        <Button disabled>{exam.examStatus === 'ENDED' ? '考试已结束' : '暂未开始'}</Button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>本节课暂无随堂考试</div>
            )}
          </div>
        )}
      </Spin>
    </Drawer>
  );
}
