// 答题页本地草稿恢复、防抖落盘、服务端自动暂存与登录收藏同步 Hook。
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { appMessage as message } from '../../utils/antdFeedback';
import { get, post } from '../../api';
import type { PublicProjectView } from '../../schema/project';
import type { AnswerValue } from '../../renderer/types';
import { installAnswerStorageCleanup, readDraft, writeDraft } from '../../utils/answerStorage';
import { useI18n } from '../../i18n/I18nProvider';
import { fetchLoggedIn } from './answerHelpers';

export function useAnswerDraftEffects(opts: {
  id: string;
  classToken?: string;
  project?: PublicProjectView;
  result?: unknown;
  values: Record<string, AnswerValue>;
  setValues: Dispatch<SetStateAction<Record<string, AnswerValue>>>;
  loggedIn: boolean | null;
  setLoggedIn: Dispatch<SetStateAction<boolean | null>>;
  setFavorites: Dispatch<SetStateAction<Set<string>>>;
  tempSaveTimerRef: MutableRefObject<number | null>;
  submittingRef: MutableRefObject<boolean>;
  submittedRef: MutableRefObject<boolean>;
}) {
  const { t } = useI18n();
  const {
    id,
    classToken,
    project,
    result,
    values,
    setValues,
    loggedIn,
    setLoggedIn,
    setFavorites,
    tempSaveTimerRef,
    submittingRef,
    submittedRef,
  } = opts;

  useEffect(() => {
    if (!project || result) return;
    if (project.answer && Object.keys(project.answer).length > 0) return;
    const draft = readDraft(id);
    const draftValues = draft?.values as Record<string, AnswerValue> | undefined;
    if (draftValues && Object.keys(draftValues).length > 0) {
      setValues(draftValues);
      message.info(t('answer.restoredDraft', '已恢复上次未提交的答案'));
    }
  }, [project, id, result, setValues, t]);

  useEffect(() => {
    if (!project || result) return;
    if (project.setting?.answerSetting?.autoSave === false) return;
    if (Object.keys(values).length === 0) return;
    const timer = window.setTimeout(() => {
      writeDraft(id, values);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [values, project, result, id]);

  useEffect(() => {
    if (!project || result) return;
    if (project.setting?.answerSetting?.autoSave === false) return;
    if (Object.keys(values).length === 0) return;
    const timer = window.setTimeout(async () => {
      tempSaveTimerRef.current = null;
      if (submittingRef.current || submittedRef.current) return;
      try {
        await post('/api/public/tempSaveAnswer', {
          projectId: id,
          classToken,
          tempSave: 0,
          answer: values,
          tempAnswer: values,
          survey: project.survey,
        });
      } catch {
        // 暂存失败不打扰用户，本地草稿仍然在
      }
    }, 8000 + Math.floor(Math.random() * 4000));
    tempSaveTimerRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (tempSaveTimerRef.current === timer) {
        tempSaveTimerRef.current = null;
      }
    };
  }, [values, project, result, id, classToken, tempSaveTimerRef, submittingRef, submittedRef]);

  useEffect(() => installAnswerStorageCleanup(), []);

  useEffect(() => {
    let alive = true;
    void fetchLoggedIn().then((ok) => {
      if (alive) setLoggedIn(ok);
    });
    return () => {
      alive = false;
    };
  }, [setLoggedIn]);

  useEffect(() => {
    if (loggedIn !== true) return;
    let alive = true;
    void get<string[]>('/api/repo/book/favorites')
      .then((ids) => {
        if (alive) setFavorites(new Set(ids ?? []));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [loggedIn, setFavorites]);
}
