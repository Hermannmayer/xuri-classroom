// 答题页题目渲染主区：加载/失败重试、练习模式逐题反馈与常规/一页一题渲染。
import type { Dispatch, FocusEvent, SetStateAction } from 'react';
import { Button, Spin } from 'antd';
import type { PublicProjectView } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { FlatQuestion } from '../../schema/flatten';
import type { AnswerValue } from '../../renderer/types';
import SchemaRenderer from '../../renderer/SchemaRenderer';
import {
  QuestionFavoriteContext,
  QuestionMarkContext,
  type QuestionFavoriteApi,
  type QuestionMarkApi,
} from '../../renderer/questions/shared';
import { PracticeFeedback } from './answerHelpers';

export interface AnswerCanvasAreaProps {
  project: PublicProjectView;
  onePage: boolean;
  currentIndex: number;
  total: number;
  currentQuestion?: FlatQuestion;
  currentSchema?: SurveySchema;
  missingVisibleQuestions: FlatQuestion[];
  loadingVisibleQuestions: FlatQuestion[];
  failedVisibleQuestions: FlatQuestion[];
  loadedCount: number;
  questionLoading: Record<string, boolean>;
  setQuestionErrors: Dispatch<SetStateAction<Record<string, boolean>>>;
  loadQuestion: (questionId: string) => Promise<SurveySchema | undefined>;
  exerciseMode: boolean;
  schemaForCanvas: SurveySchema;
  visibleFlowSchemas: SurveySchema[];
  visibleQuestions: FlatQuestion[];
  passMode: boolean;
  passLockedQuestion: string | null;
  values: Record<string, AnswerValue>;
  displays: Record<string, boolean>;
  practiceTouched: Record<string, boolean>;
  markPracticeTouched: (qId: string) => void;
  handlePassBlur: (event: FocusEvent<HTMLDivElement>) => void;
  handleAutoNextBlur: (event: FocusEvent<HTMLDivElement>) => void;
  handleChange: (qId: string, v: AnswerValue) => void;
  dataNumberOffset: (questionId?: string) => number;
  favoriteApi: QuestionFavoriteApi;
  markApi: QuestionMarkApi;
}

export function AnswerCanvasArea(props: AnswerCanvasAreaProps) {
  const {
    project,
    onePage,
    currentIndex,
    total,
    currentQuestion,
    currentSchema,
    missingVisibleQuestions,
    loadingVisibleQuestions,
    failedVisibleQuestions,
    loadedCount,
    questionLoading,
    setQuestionErrors,
    loadQuestion,
    exerciseMode,
    schemaForCanvas,
    visibleFlowSchemas,
    visibleQuestions,
    passMode,
    passLockedQuestion,
    values,
    displays,
    practiceTouched,
    markPracticeTouched,
    handlePassBlur,
    handleAutoNextBlur,
    handleChange,
    dataNumberOffset,
    favoriteApi,
    markApi,
  } = props;

  if (onePage ? !currentSchema : missingVisibleQuestions.length > 0) {
    return (
      <div
        style={{
          minHeight: 220,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--bp-text-soft)',
        }}
      >
        {(onePage
          ? Boolean(currentQuestion && questionLoading[currentQuestion.id])
          : loadingVisibleQuestions.length > 0) ? (
          <>
            <Spin />
            <span>{onePage ? '正在加载题目…' : `正在加载题目 ${loadedCount} / ${total}`}</span>
          </>
        ) : (
          <>
            <span>题目加载失败，请检查网络后重试。</span>
            <Button
              onClick={() => {
                const retryIds =
                  onePage && currentQuestion
                    ? [currentQuestion.id]
                    : failedVisibleQuestions.map((question) => question.id);
                setQuestionErrors((prev) => {
                  const next = { ...prev };
                  retryIds.forEach((questionId) => delete next[questionId]);
                  return next;
                });
                void Promise.all(retryIds.map((questionId) => loadQuestion(questionId)));
              }}
            >
              重试
            </Button>
          </>
        )}
      </div>
    );
  }

  if (exerciseMode) {
    return (
      <QuestionFavoriteContext.Provider value={favoriteApi}>
        <QuestionMarkContext.Provider value={onePage ? null : markApi}>
          {(onePage ? (schemaForCanvas.children ?? []) : visibleFlowSchemas).map((schema, index) => {
            const isStructure =
              schema.type === 'Remark' || schema.type === 'SplitLine' || schema.type === 'QuestionSet';
            const isMaterial = schema.type === 'File' || isStructure;
            const questionIndex = isMaterial
              ? -1
              : onePage
                ? currentIndex
                : visibleQuestions.findIndex((question) => question.id === schema.id);
            const locked = !isMaterial && passLockedQuestion === schema.id;
            return (
              <div
                key={schema.id}
                onBlur={
                  isMaterial
                    ? undefined
                    : (event) => {
                        markPracticeTouched(schema.id);
                        if (passMode) handlePassBlur(event);
                      }
                }
                style={locked ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
              >
                <SchemaRenderer
                  schema={{
                    ...(project.survey ?? { id: project.id, title: project.name ?? '', type: 'Survey', attribute: {} }),
                    children: [schema],
                  }}
                  values={values}
                  onChange={handleChange}
                  mode="answer"
                  displays={displays}
                  numberOffset={isMaterial ? 0 : questionIndex < 0 ? index : dataNumberOffset(schema.id)}
                />
                {!isMaterial && (
                  <PracticeFeedback
                    schema={schema}
                    value={values[schema.id]}
                    touched={Boolean(practiceTouched[schema.id])}
                    timedOut={locked}
                  />
                )}
              </div>
            );
          })}
        </QuestionMarkContext.Provider>
      </QuestionFavoriteContext.Provider>
    );
  }

  return (
    <QuestionFavoriteContext.Provider value={favoriteApi}>
      <QuestionMarkContext.Provider value={onePage ? null : markApi}>
        <div
          onBlur={(event) => {
            if (passMode) handlePassBlur(event);
            handleAutoNextBlur(event);
          }}
        >
          <SchemaRenderer
            schema={schemaForCanvas}
            values={values}
            onChange={handleChange}
            mode="answer"
            displays={displays}
            numberOffset={onePage ? dataNumberOffset(currentQuestion?.id) : 0}
          />
        </div>
      </QuestionMarkContext.Provider>
    </QuestionFavoriteContext.Provider>
  );
}
