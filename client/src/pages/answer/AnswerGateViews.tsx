// 答题页前置门禁（微信/密码/登录）与提交完成结果视图。
import { Alert, Button, Input } from 'antd';
import DOMPurify from 'dompurify';
import type { PublicProjectView } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { AnswerValue } from '../../renderer/types';
import { flattenSchema } from '../../schema/flatten';
import { buildView, QuestionCard } from '../../features/exam/ExamResult';
import AnonymousAnswersDrawer from './AnonymousAnswersDrawer';

export function AnswerPasswordGate(props: {
  password: string;
  setPassword: (val: string) => void;
  submitPassword: () => void;
  showHomeButton: boolean;
  onGoHome: () => void;
}) {
  const { password, setPassword, submitPassword, showHomeButton, onGoHome } = props;
  return (
    <div style={{ maxWidth: 420, margin: '80px auto', padding: 16 }}>
      <div style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', padding: 24 }}>
        <div className="bp-title" style={{ fontSize: 14, marginBottom: 12 }}>
          需要密码
        </div>
        <Input.Password
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="请输入答题密码"
          onPressEnter={submitPassword}
        />
        <Button type="primary" block style={{ marginTop: 12 }} onClick={submitPassword}>
          进入
        </Button>
        {showHomeButton && (
          <Button block style={{ marginTop: 8 }} onClick={onGoHome}>
            返回首页
          </Button>
        )}
      </div>
    </div>
  );
}

export function AnswerResultView(props: {
  id: string;
  project: PublicProjectView;
  result: { examScore?: number };
  resultSurvey?: SurveySchema;
  values: Record<string, AnswerValue>;
  answersOpen: boolean;
  setAnswersOpen: (open: boolean) => void;
  loggedIn: boolean | null | undefined;
  previewMode: boolean;
  wrongPracticeEnabled: boolean;
  safeRedirectUrl?: string;
  redirectLeft: number | null;
  setRedirectLeft: (val: number | null) => void;
  modifyAnswer: () => void;
  openPickedAnswer: (answerId: string) => void;
  navigate: (to: string) => void;
}) {
  const {
    id,
    project,
    result,
    resultSurvey,
    values,
    answersOpen,
    setAnswersOpen,
    loggedIn,
    previewMode,
    wrongPracticeEnabled,
    safeRedirectUrl,
    redirectLeft,
    setRedirectLeft,
    modifyAnswer,
    openPickedAnswer,
    navigate,
  } = props;

  const html = project.submittedHtml || project.setting?.submittedSetting?.contentHtml;
  const showAnalysis = Boolean(project.setting?.submittedSetting?.answerAnalysis);
  const analysisSurvey = resultSurvey ?? project.survey;
  const analysisViews =
    showAnalysis && analysisSurvey
      ? flattenSchema(analysisSurvey).map((q) => buildView(q, values[q.id]))
      : [];

  return (
    <div style={{ maxWidth: 780, margin: '48px auto', padding: 16 }}>
      <AnonymousAnswersDrawer
        open={answersOpen}
        projectId={id}
        projectName={project.name}
        loggedIn={loggedIn === true}
        onClose={() => setAnswersOpen(false)}
        onPick={openPickedAnswer}
      />
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 40, color: 'var(--bp-orange)' }}>✓</div>
        <div className="bp-title" style={{ fontSize: 18, margin: '12px 0' }}>
          已提交
        </div>
        {html ? (
          <div
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(html, {
                FORBID_TAGS: ['form', 'input', 'textarea', 'select', 'button', 'iframe', 'object', 'embed', 'style'],
                FORBID_ATTR: ['style'],
              }),
            }}
          />
        ) : (
          <div style={{ color: 'var(--bp-text-soft)', fontSize: 13 }}>感谢你的填写。</div>
        )}
        {typeof result.examScore === 'number' && (
          <div style={{ marginTop: 12, fontSize: 15 }}>
            得分：<span style={{ color: 'var(--bp-orange)' }}>{result.examScore}</span>
          </div>
        )}
        {project.setting?.submittedSetting?.enableUpdate && (
          <Button style={{ marginTop: 16, marginRight: 8 }} onClick={modifyAnswer}>
            修改答案
          </Button>
        )}
        <Button style={{ marginTop: 16, marginRight: 8 }} onClick={() => setAnswersOpen(true)}>
          我的答卷
        </Button>

        {wrongPracticeEnabled && (
          <Button
            style={{ marginTop: 16, marginRight: loggedIn === true && !previewMode ? 8 : 0 }}
            onClick={() =>
              navigate(
                `/repo/book/practice?scope=project&projectId=${encodeURIComponent(id)}&projectName=${encodeURIComponent(project.name ?? '')}`,
              )
            }
          >
            练本场错题
          </Button>
        )}
        {loggedIn === true && !previewMode && (
          <>
            <Button style={{ marginTop: 16, marginRight: 8 }} onClick={() => navigate('/tasks')}>
              我的任务
            </Button>
            <Button type="primary" style={{ marginTop: 16 }} onClick={() => navigate('/home')}>
              返回首页
            </Button>
          </>
        )}

        {safeRedirectUrl && redirectLeft !== null && (
          <div style={{ marginTop: 16, fontSize: 12, color: 'var(--bp-text-soft)' }}>
            <div>
              {redirectLeft > 0 ? `${redirectLeft} 秒后自动前往发布方设置的页面…` : '正在跳转…'}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 8 }}>
              <Button
                size="small"
                type="primary"
                onClick={() => {
                  window.location.href = safeRedirectUrl;
                }}
              >
                立即前往
              </Button>
              <Button size="small" onClick={() => setRedirectLeft(null)}>
                留在本页
              </Button>
            </div>
          </div>
        )}
      </div>

      {analysisViews.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <div className="bp-title" style={{ fontSize: 12, marginBottom: 10, letterSpacing: '0.16em' }}>
            ANALYSIS / 答案解析
          </div>
          {analysisViews.map((view) => (
            <QuestionCard key={view.q.id} view={view} />
          ))}
        </div>
      )}
    </div>
  );
}

export function AnswerLoginGate() {
  return (
    <div style={{ maxWidth: 480, margin: '80px auto', padding: 16 }}>
      <Alert
        type="info"
        showIcon
        title="需要登录后作答"
        description="这份问卷要求登录，请先登录再回到这个链接。"
        action={
          <Button
            size="small"
            type="primary"
            href={`/user/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}
          >
            去登录
          </Button>
        }
      />
    </div>
  );
}
