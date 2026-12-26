// 答题页顶部提示条、匿名答题人姓名栏、进度条与状态警示横幅。
import { Alert, Input } from 'antd';

export function AnswerNameAndBanners(props: {
  showAnswererName: boolean;
  nameRequired: boolean;
  answererName: string;
  changeAnswererName: (val: string) => void;
  showProgress: boolean;
  onePage: boolean;
  currentIndex: number;
  total: number;
  answeredCount: number;
  passMode: boolean;
  passModePerSeconds?: number;
  examLocked: boolean;
  jumpEnded: boolean;
}) {
  const {
    showAnswererName,
    nameRequired,
    answererName,
    changeAnswererName,
    showProgress,
    onePage,
    currentIndex,
    total,
    answeredCount,
    passMode,
    passModePerSeconds,
    examLocked,
    jumpEnded,
  } = props;

  return (
    <>
      {showAnswererName && (
        <div
          className="sk-answer-name"
          style={{
            maxWidth: 1080,
            margin: '10px auto 0',
            padding: '0 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
            答题人
            {nameRequired ? <span style={{ color: 'var(--bp-orange)', marginLeft: 2 }}>*</span> : null}
          </span>
          <Input
            size="small"
            value={answererName}
            maxLength={64}
            style={{ maxWidth: 260 }}
            placeholder={nameRequired ? '请填写姓名（必填）' : '姓名（选填，会显示在成绩单上）'}
            aria-label="答题人姓名"
            onChange={(e) => changeAnswererName(e.target.value)}
          />
          {!nameRequired && (
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              留空也可以；登录账号会自动用账号姓名
            </span>
          )}
        </div>
      )}

      {showProgress && (
        <div className="sk-answer-progress">
          <div
            style={{
              width: `${
                onePage
                  ? ((currentIndex + 1) / Math.max(total, 1)) * 100
                  : (answeredCount / Math.max(total, 1)) * 100
              }%`,
            }}
          />
        </div>
      )}

      {passMode && (
        <div style={{ maxWidth: 1080, margin: '12px auto 0', padding: '0 16px' }}>
          <div
            style={{
              border: '1px dashed var(--bp-orange-line)',
              borderRadius: 'var(--xuri-radius-md)',
              padding: '6px 10px',
              fontSize: 12,
              lineHeight: 1.7,
              color: 'var(--bp-text-soft)',
            }}
          >
            闯关模式：每题限时{passModePerSeconds ? ` ${passModePerSeconds} 秒` : ''}
            ，到点自动锁题并进入下一题；超时题交卷时按 0 分计，已答过的题不能回头修改。
          </div>
        </div>
      )}

      {examLocked && (
        <div style={{ maxWidth: 1080, margin: '12px auto 0', padding: '0 16px' }}>
          <Alert
            type="error"
            showIcon
            title="切屏次数已达上限，已自动交卷"
            description="本次作答已按考试规则自动提交，不能再修改答案。如需重考，请联系发布方。"
          />
        </div>
      )}

      {jumpEnded && (
        <div style={{ maxWidth: 1080, margin: '12px auto 0', padding: '0 16px' }}>
          <Alert type="info" showIcon title="已按跳转规则结束，后面的题不再显示，可直接交卷" />
        </div>
      )}
    </>
  );
}
