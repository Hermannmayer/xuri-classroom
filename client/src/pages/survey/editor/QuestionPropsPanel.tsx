/**
 * 隔离单题属性编辑面板：本地缓冲标题输入并防抖提交，避免每次敲字触发全卷重渲染。
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Alert, Button, Input } from 'antd';
import { ThunderboltOutlined } from '@ant-design/icons';
import { DATA_TYPES, type SurveySchema } from '../../../schema/types';
import type { FlatQuestion } from '../../../schema/flatten';
import AttributePanel, { type RuleCopySource } from '../../../designer/AttributePanel';
import { questionTypeInfo } from '../../../designer/defaults';
import RichTextEditor from '../../../components/RichTextEditor';
import FileQuestionEditor from './FileQuestionEditor';

interface QuestionPropsPanelProps {
  projectId: string;
  selected?: SurveySchema;
  canAi: boolean;
  aiBeforeSnapshot?: boolean;
  scoringEnabled: boolean;
  candidateQuestions: FlatQuestion[];
  followingQuestions: FlatQuestion[];
  flatQuestions: FlatQuestion[];
  visibleRuleSources?: RuleCopySource[];
  onPatchNode: (patch: Partial<SurveySchema>) => void;
  onPatchAttribute: (patch: Record<string, unknown>) => void;
  onPatchFileIds: (update: (ids: string[]) => string[]) => void;
  onOpenAiRewrite: (questionId: string) => void;
  onRestoreAiBefore: (questionId: string) => void;
}

const QuestionPropsPanel = memo(function QuestionPropsPanel({
  projectId,
  selected,
  canAi,
  aiBeforeSnapshot,
  scoringEnabled,
  candidateQuestions,
  followingQuestions,
  flatQuestions,
  visibleRuleSources,
  onPatchNode,
  onPatchAttribute,
  onPatchFileIds,
  onOpenAiRewrite,
  onRestoreAiBefore,
}: QuestionPropsPanelProps) {
  const [localTitle, setLocalTitle] = useState(selected?.title ?? '');
  const titleTimerRef = useRef<number | null>(null);
  const pendingTitleRef = useRef<{ id: string; commit: () => void } | null>(null);
  const isComposingRef = useRef(false);
  const prevSelectedIdRef = useRef<string | undefined>(selected?.id);
  const lastCommittedTitleRef = useRef<string | null>(null);

  const flushPendingTitle = () => {
    if (titleTimerRef.current !== null) {
      window.clearTimeout(titleTimerRef.current);
      titleTimerRef.current = null;
    }
    if (pendingTitleRef.current) {
      const pending = pendingTitleRef.current;
      pendingTitleRef.current = null;
      pending.commit();
    }
  };

  useEffect(() => {
    const incomingTitle = selected?.title ?? '';
    if (prevSelectedIdRef.current !== selected?.id) {
      if (pendingTitleRef.current && pendingTitleRef.current.id !== selected?.id) {
        flushPendingTitle();
      }
      prevSelectedIdRef.current = selected?.id;
      lastCommittedTitleRef.current = null;
      isComposingRef.current = false;
      setLocalTitle(incomingTitle);
      return;
    }
    if (isComposingRef.current) return;
    if (pendingTitleRef.current && pendingTitleRef.current.id === selected?.id) return;
    if (lastCommittedTitleRef.current !== null && incomingTitle === lastCommittedTitleRef.current) {
      lastCommittedTitleRef.current = null;
      return;
    }
    lastCommittedTitleRef.current = null;
    setLocalTitle(incomingTitle);
  }, [selected?.id, selected?.title]);

  useEffect(() => {
    return () => {
      flushPendingTitle();
    };
  }, []);

  const scheduleTitleCommit = (nextTitle: string) => {
    if (titleTimerRef.current !== null) {
      window.clearTimeout(titleTimerRef.current);
    }
    const targetId = selected?.id ?? '';
    const commit = () => {
      lastCommittedTitleRef.current = nextTitle;
      onPatchNode({ title: nextTitle });
    };
    pendingTitleRef.current = { id: targetId, commit };
    titleTimerRef.current = window.setTimeout(() => {
      titleTimerRef.current = null;
      pendingTitleRef.current = null;
      commit();
    }, 150);
  };

  const handleTitleChange = (nextTitle: string, composing: boolean) => {
    setLocalTitle(nextTitle);
    if (composing || isComposingRef.current) {
      if (titleTimerRef.current !== null) {
        window.clearTimeout(titleTimerRef.current);
        titleTimerRef.current = null;
      }
      return;
    }
    scheduleTitleCommit(nextTitle);
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
    if (titleTimerRef.current !== null) {
      window.clearTimeout(titleTimerRef.current);
      titleTimerRef.current = null;
    }
  };

  const handleCompositionEnd = (nextTitle: string) => {
    isComposingRef.current = false;
    setLocalTitle(nextTitle);
    scheduleTitleCommit(nextTitle);
  };

  const flushTitle = () => {
    isComposingRef.current = false;
    flushPendingTitle();
  };

  if (!selected) {
    return (
      <div style={{ padding: 24, textAlign: 'center', color: 'var(--bp-text-soft)', fontSize: 12 }}>
        选中一道题或题组查看属性
      </div>
    );
  }

  const typeInfo = questionTypeInfo(selected);

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 4,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className="bp-title" style={{ fontSize: 13 }}>
            {typeInfo.label}
          </span>
          <span className="bp-tag">{selected.type}</span>
        </div>
        {canAi && DATA_TYPES.has(selected.type) && (
          <Button size="small" type="text" icon={<ThunderboltOutlined />} onClick={() => onOpenAiRewrite(selected.id)}>
            AI 优化
          </Button>
        )}
      </div>
      {typeInfo.hint && (
        <div style={{ fontSize: 11, color: 'var(--bp-hint)', lineHeight: 1.5, marginBottom: 8 }}>
          {typeInfo.hint}
        </div>
      )}
      <hr className="bp-dim" style={{ margin: '0 0 10px' }} />

      {aiBeforeSnapshot && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 10, alignItems: 'flex-start' }}
          title={<span style={{ fontSize: 12 }}>这道题的题干被 AI 改过，改之前的样子已留快照</span>}
          action={
            <Button size="small" onClick={() => onRestoreAiBefore(selected.id)}>
              恢复原题干
            </Button>
          }
        />
      )}
      {selected.type === 'Remark' ? (
        <>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>说明内容（页面上显示的文字）</div>
          <RichTextEditor
            value={String(selected.attribute?.content ?? '')}
            onChange={(html) => onPatchAttribute({ content: html })}
            placeholder="输入这段说明文字，可插入图片"
            ownerType="project"
            ownerId={projectId}
            questionId={selected.id}
          />
          <div style={{ fontSize: 11, color: 'var(--bp-hint)', lineHeight: 1.7, margin: '4px 0 12px' }}>
            说明题不显示标题，只显示这段内容；图片会跟随本试卷清理。
          </div>
        </>
      ) : selected.type === 'SplitLine' ? (
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
          分割线没有文字内容，可拖动调整位置，或在下方配置显隐规则。
        </div>
      ) : (
        <>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>
            {selected.type === 'QuestionSet' ? '题组标头' : '标题'}
          </div>
          {selected.attribute?.richTitle ? (
            <RichTextEditor
              value={selected.title}
              onChange={(html) => onPatchNode({ title: html })}
              placeholder="输入题干，可插入图片"
              minHeight={80}
              ownerType="project"
              ownerId={projectId}
              questionId={selected.id}
            />
          ) : (
            <Input
              value={localTitle}
              onChange={(e) => handleTitleChange(e.target.value, Boolean((e.nativeEvent as InputEvent)?.isComposing))}
              onCompositionStart={handleCompositionStart}
              onCompositionEnd={(e) => handleCompositionEnd(e.currentTarget.value)}
              onBlur={flushTitle}
              style={{ marginBottom: 10 }}
            />
          )}
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', margin: '10px 0 4px' }}>描述</div>
          <RichTextEditor
            value={selected.description ?? ''}
            onChange={(html) => onPatchNode({ description: html })}
            placeholder={selected.type === 'QuestionSet' ? '输入本大题作答说明（可选）' : '输入题目描述，可插入图片'}
            ownerType="project"
            ownerId={projectId}
            questionId={selected.id}
          />
          {selected.type === 'File' && (
            <FileQuestionEditor
              schema={selected}
              projectId={projectId}
              onAttributeChange={onPatchAttribute}
              onNodeChange={onPatchNode}
              onFileIdsChange={onPatchFileIds}
            />
          )}
        </>
      )}
      <AttributePanel
        schema={selected}
        onChange={onPatchAttribute}
        questions={candidateQuestions}
        questionsAfter={followingQuestions}
        questionsAll={flatQuestions}
        visibleRuleSources={visibleRuleSources}
        onPatchNode={onPatchNode}
        ownerType="project"
        ownerId={projectId}
        scoring={scoringEnabled}
      />
    </>
  );
});

export default QuestionPropsPanel;
