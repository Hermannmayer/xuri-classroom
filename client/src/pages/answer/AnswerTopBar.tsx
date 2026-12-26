// 答题页顶部信息栏：返回按钮、标题/场次、倒计时、切屏计数、全屏/缩放/主题切换。
import type { MutableRefObject } from 'react';
import { Button } from 'antd';
import {
  ArrowLeftOutlined,
  FileTextOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  MoonOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { appMessage as message } from '../../utils/antdFeedback';
import type { PublicProjectView } from '../../schema/project';
import ZoomControl from '../../components/ZoomControl';
import ExamCountdown from './ExamCountdown';

export interface AnswerTopBarProps {
  id: string;
  project: PublicProjectView;
  canGoBack: boolean;
  goBack: () => void;
  exerciseMode: boolean;
  sessionName?: string;
  setAnswersOpen: (open: boolean) => void;
  classToken?: string;
  freshAttempt: boolean;
  startedAt?: number;
  serverOffsetMs: number;
  minSubmitMinutes?: number;
  sessionEndAt?: string;
  passMode: boolean;
  passModePerSeconds?: number;
  passQuestionId?: string;
  passDeadlineRef: MutableRefObject<number>;
  submittedRef: MutableRefObject<boolean>;
  doSubmitRef: MutableRefObject<(mode: 'manual' | 'auto') => Promise<void>>;
  finishPassQuestion: (timeout: boolean) => void;
  switchCount: number;
  switchLimit?: number | null;
  canFullscreen: boolean;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  zoom: number;
  changeZoom: (val: number) => void;
  isMobile: boolean;
  mode: 'light' | 'dark';
  toggleTheme: () => void;
}

export function AnswerTopBar(props: AnswerTopBarProps) {
  const {
    id,
    project,
    canGoBack,
    goBack,
    exerciseMode,
    sessionName,
    setAnswersOpen,
    classToken,
    freshAttempt,
    startedAt,
    serverOffsetMs,
    minSubmitMinutes,
    sessionEndAt,
    passMode,
    passModePerSeconds,
    passQuestionId,
    passDeadlineRef,
    submittedRef,
    doSubmitRef,
    finishPassQuestion,
    switchCount,
    switchLimit,
    canFullscreen,
    isFullscreen,
    toggleFullscreen,
    zoom,
    changeZoom,
    isMobile,
    mode,
    toggleTheme,
  } = props;

  return (
    <div className="sk-answer-top">
      {canGoBack && (
        <Button
          size="small"
          className="sk-answer-back"
          icon={<ArrowLeftOutlined />}
          onClick={goBack}
          title="返回上一级"
          aria-label="返回上一级"
        >
          <span className="sk-answer-back-label">返回上一级</span>
        </Button>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
          {project?.setting?.mode === 'exam'
            ? 'EXAM / 在线考试'
            : exerciseMode
              ? 'PRACTICE / 在线练习'
              : 'SURVEY / 问卷填写'}
        </div>
        <div
          className="bp-title"
          style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {project.name}
        </div>
        {sessionName && (
          <div
            title="当前场次"
            style={{
              fontSize: 11,
              color: 'var(--bp-orange)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            场次：{sessionName}
          </div>
        )}
      </div>
      <Button
        size="small"
        className="sk-answer-back"
        icon={<FileTextOutlined />}
        onClick={() => setAnswersOpen(true)}
        title="我的答卷"
        aria-label="我的答卷"
      >
        <span className="sk-answer-back-label">我的答卷</span>
      </Button>
      <ExamCountdown
        projectId={id}
        classToken={classToken}
        freshAttempt={freshAttempt}
        startedAt={startedAt}
        serverOffsetMs={serverOffsetMs}
        maxSubmitMinutes={project?.setting?.examSetting?.maxSubmitMinutes}
        minSubmitMinutes={minSubmitMinutes}
        examEndTime={project?.setting?.examSetting?.endTime}
        sessionEndAt={sessionEndAt}
        passMode={passMode}
        passModePerSeconds={passModePerSeconds}
        passQuestionId={passQuestionId}
        passDeadlineRef={passDeadlineRef}
        submittedRef={submittedRef}
        onExamTimeout={() => {
          message.warning('答题时间到，已自动交卷');
          void doSubmitRef.current('auto');
        }}
        onSessionTimeout={() => {
          message.warning('本场次已结束，已自动交卷');
          void doSubmitRef.current('auto');
        }}
        onPassTimeout={() => finishPassQuestion(true)}
      />
      {switchCount > 0 && (
        <span style={{ fontSize: 11, color: 'var(--bp-orange)' }} title="已切屏次数">
          切屏 {switchCount}
          {switchLimit !== undefined && switchLimit !== null ? ` / ${switchLimit}` : ''}
        </span>
      )}
      {project?.setting?.mode === 'exam' && canFullscreen && (
        <Button
          type="text"
          size="small"
          aria-label={isFullscreen ? '退出全屏' : '全屏答题'}
          title={isFullscreen ? '退出全屏' : '全屏答题'}
          icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
          onClick={toggleFullscreen}
        />
      )}
      <ZoomControl value={zoom} onChange={changeZoom} compact={isMobile} hideLabel />
      <Button
        type="text"
        size="small"
        aria-label={mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
        title={mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
        icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
        onClick={toggleTheme}
      />
    </div>
  );
}
