// 答题页题目按需加载、批量预加载与附件题补拉 Hook。
import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { appMessage as message } from '../../utils/antdFeedback';
import { post } from '../../api';
import type { PublicProjectView } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { FlatQuestion } from '../../schema/flatten';
import { useI18n } from '../../i18n/I18nProvider';
import { mapWithConcurrency, type AnswerOutlineItem } from './answerHelpers';

export function useAnswerBatchLoader(opts: {
  id: string;
  answerId?: string;
  classToken?: string;
  previewMode: boolean;
  project?: PublicProjectView;
  result?: unknown;
  onePage: boolean;
  currentIndex: number;
  visibleQuestions: FlatQuestion[];
  questionCache: Record<string, SurveySchema>;
  questionCacheRef: MutableRefObject<Record<string, SurveySchema>>;
  questionPendingRef: MutableRefObject<Map<string, Promise<SurveySchema>>>;
  questionErrors: Record<string, boolean>;
  setQuestionCache: Dispatch<SetStateAction<Record<string, SurveySchema>>>;
  setQuestionLoading: Dispatch<SetStateAction<Record<string, boolean>>>;
  setQuestionErrors: Dispatch<SetStateAction<Record<string, boolean>>>;
}) {
  const { t } = useI18n();
  const {
    id,
    answerId,
    classToken,
    previewMode,
    project,
    result,
    onePage,
    currentIndex,
    visibleQuestions,
    questionCache,
    questionCacheRef,
    questionPendingRef,
    questionErrors,
    setQuestionCache,
    setQuestionLoading,
    setQuestionErrors,
  } = opts;

  const loadQuestion = useCallback(
    async (questionId: string): Promise<SurveySchema | undefined> => {
      if (!project) return undefined;
      const cached = questionCacheRef.current[questionId];
      if (cached) return cached;
      const pending = questionPendingRef.current.get(questionId);
      if (pending) return pending;
      setQuestionLoading((prev) => ({ ...prev, [questionId]: true }));
      const request = post<SurveySchema>('/api/public/question', {
        id,
        answerId,
        questionId,
        classToken,
        preview: previewMode,
      });
      questionPendingRef.current.set(questionId, request);
      try {
        const schema = await request;
        questionCacheRef.current = { ...questionCacheRef.current, [questionId]: schema };
        setQuestionCache(questionCacheRef.current);
        setQuestionErrors((prev) => ({ ...prev, [questionId]: false }));
        return schema;
      } catch (error) {
        setQuestionErrors((prev) => ({ ...prev, [questionId]: true }));
        message.error((error as Error).message || t('answer.questionsLoadFailed', '题目加载失败，请重试'));
        return undefined;
      } finally {
        questionPendingRef.current.delete(questionId);
        setQuestionLoading((prev) => ({ ...prev, [questionId]: false }));
      }
    },
    [id, answerId, project, previewMode, classToken, questionCacheRef, questionPendingRef, setQuestionCache, setQuestionLoading, setQuestionErrors, t],
  );

  useEffect(() => {
    if (!project || result || !visibleQuestions.length) return;
    const targets = (onePage
      ? [visibleQuestions[currentIndex]?.id, visibleQuestions[currentIndex + 1]?.id].filter(
          (questionId): questionId is string => Boolean(questionId),
        )
      : visibleQuestions.map((question) => question.id)
    ).filter((questionId) => !questionCacheRef.current[questionId] && !questionErrors[questionId]);
    if (!targets.length) return;
    if (targets.length === 1) {
      void loadQuestion(targets[0]);
      return;
    }
    let alive = true;
    const chunks: string[][] = [];
    for (let i = 0; i < targets.length; i += 25) {
      chunks.push(targets.slice(i, i + 25));
    }
    void mapWithConcurrency(chunks, 2, async (batchIds) => {
      try {
        const schemas = await post<SurveySchema[]>('/api/public/questions/batch', {
          id,
          answerId,
          questionIds: batchIds,
          classToken,
          preview: previewMode,
        });
        if (!alive || !Array.isArray(schemas)) return;
        const nextCache = { ...questionCacheRef.current };
        schemas.forEach((schema) => {
          if (schema?.id) nextCache[schema.id] = schema;
        });
        questionCacheRef.current = nextCache;
        setQuestionCache(nextCache);
      } catch {
        await mapWithConcurrency(batchIds, 3, async (qid) => {
          await loadQuestion(qid);
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [project, result, onePage, currentIndex, visibleQuestions, questionErrors, loadQuestion, id, answerId, classToken, previewMode, questionCacheRef, setQuestionCache]);

  useEffect(() => {
    if (!project || result) return;
    const ids = (project.outline ?? [])
      .filter(
        (item) =>
          item.type === 'File' &&
          !Array.isArray((item as AnswerOutlineItem).fileIds) &&
          !questionCacheRef.current[item.id],
      )
      .map((item) => item.id);
    if (!ids.length) return;
    let alive = true;
    void post<SurveySchema[]>('/api/public/questions/batch', {
      id,
      answerId,
      questionIds: ids.slice(0, 50),
      classToken,
      preview: previewMode,
    })
      .then((schemas) => {
        if (!alive || !Array.isArray(schemas)) return;
        const nextCache = { ...questionCacheRef.current };
        schemas.forEach((schema) => {
          if (schema?.id) nextCache[schema.id] = schema;
        });
        questionCacheRef.current = nextCache;
        setQuestionCache(nextCache);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, answerId, classToken, previewMode, project, result, questionCache, questionCacheRef, setQuestionCache]);

  return { loadQuestion };
}
