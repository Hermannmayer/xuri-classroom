// 答题页异常重试页与微信授权前置门禁视图。
import { Alert, Button } from 'antd';
import { appMessage as message } from '../../utils/antdFeedback';
import { startSurveyWechatOAuth } from '../../api/oauth';
import { removeAnswerId, removeDraft } from '../../utils/answerStorage';

export function AnswerFatalGate(props: {
  id: string;
  fatal: string;
  classToken?: string;
  sessionToken?: string;
  loggedIn?: boolean;
  previewMode: boolean;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
}) {
  const { id, fatal, classToken, sessionToken, loggedIn, previewMode, navigate } = props;
  const retry = (keepClassToken: boolean, clearLocalDraft: boolean) => {
    if (clearLocalDraft) {
      removeAnswerId(id);
      removeDraft(id);
    }
    try {
      sessionStorage.removeItem(`sk-exam-timer:${id}${classToken ? ':' + classToken : ''}`);
    } catch {
      // ignore storage errors
    }
    const params = new URLSearchParams();
    if (keepClassToken && classToken) params.set('classToken', classToken);
    if (sessionToken) params.set('s', sessionToken);
    if (clearLocalDraft) params.set('fresh', '1');
    const qs = params.toString();
    navigate('/s/' + id + (qs ? '?' + qs : ''), { replace: true });
  };
  return (
    <div style={{ maxWidth: 480, margin: '80px auto', padding: 16 }}>
      <Alert type="warning" showIcon title="无法打开这份问卷" description={fatal} />
      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <Button type="primary" onClick={() => retry(true, false)}>
          刷新重试
        </Button>
        <Button onClick={() => retry(true, true)}>清空草稿重试</Button>
        {classToken && <Button onClick={() => retry(false, false)}>去掉班级参数重试</Button>}
        {loggedIn === true && !previewMode && (
          <Button onClick={() => navigate('/home')}>返回首页</Button>
        )}
      </div>
    </div>
  );
}

export function AnswerWechatGate(props: {
  id: string;
  wechatAuthLoading: boolean;
  setWechatAuthLoading: (loading: boolean) => void;
}) {
  const { id, wechatAuthLoading, setWechatAuthLoading } = props;
  const startWechat = async () => {
    setWechatAuthLoading(true);
    try {
      const res = await startSurveyWechatOAuth(id, location.pathname + location.search);
      if (res?.authorizationUrl) {
        window.location.href = res.authorizationUrl;
        return;
      }
      message.error('未能获取微信授权链接');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setWechatAuthLoading(false);
    }
  };
  return (
    <div style={{ maxWidth: 480, margin: '80px auto', padding: 16 }}>
      <Alert
        type="info"
        showIcon
        title="需要微信授权后作答"
        description="本问卷需通过微信授权确认身份后作答，请在微信内点击下方按钮继续。"
        action={
          <Button size="small" type="primary" loading={wechatAuthLoading} onClick={() => void startWechat()}>
            微信授权进入
          </Button>
        }
      />
    </div>
  );
}
