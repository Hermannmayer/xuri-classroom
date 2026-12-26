// 答题页答题卡视图、题目标记与收藏能力 Hook。
import { useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import { FileTextOutlined } from '@ant-design/icons';
import { appMessage as message } from '../../utils/antdFeedback';
import { post } from '../../api';
import type { PublicProjectView } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { FlatQuestion } from '../../schema/flatten';
import AnswerSheetView from '../../components/AnswerSheetView';
import { groupAnswerSheetItems, type SheetViewMode } from '../../utils/answerSheet';
import { readMarks, writeMarks } from '../../utils/answerStorage';
import type { QuestionFavoriteApi, QuestionMarkApi } from '../../renderer/questions/shared';
import { useI18n } from '../../i18n/I18nProvider';

export function useAnswerSheetAndMarks(opts: {
  id: string;
  loggedIn: boolean | null;
  project?: PublicProjectView;
  onePage: boolean;
  passMode: boolean;
  currentIndex: number;
  visibleQuestions: FlatQuestion[];
  answered: Record<string, boolean>;
  requiredMap: Record<string, boolean>;
  marks: Record<string, boolean>;
  setMarks: Dispatch<SetStateAction<Record<string, boolean>>>;
  favorites: Set<string>;
  setFavorites: Dispatch<SetStateAction<Set<string>>>;
  sheetViewMode: SheetViewMode;
  handleSheetViewModeChange: (mode: SheetViewMode) => void;
  jumpTo: (index: number) => void;
  dataNumberOffset: (qId?: string) => number;
}) {
  const { t } = useI18n();
  const {
    id,
    loggedIn,
    project,
    onePage,
    passMode,
    currentIndex,
    visibleQuestions,
    answered,
    requiredMap,
    marks,
    setMarks,
    favorites,
    setFavorites,
    sheetViewMode,
    handleSheetViewModeChange,
    jumpTo,
    dataNumberOffset,
  } = opts;

  const toggleFavorite = useCallback(
    async (schema: SurveySchema) => {
      if (loggedIn !== true) {
        message.warning(t('answer.loginToFavorite', '登录后才能收藏题目'));
        return;
      }
      try {
        const next = await post<boolean>('/api/repo/book/favorite', {
          templateId: schema.id,
          name: schema.title,
          projectId: project?.mode === 'exam' ? id : undefined,
        });
        setFavorites((prev) => {
          const copy = new Set(prev);
          if (next) copy.add(schema.id);
          else copy.delete(schema.id);
          return copy;
        });
        message.success(
          next
            ? t('answer.favoritedToast', '已收藏，可在练习册里继续做')
            : t('answer.unfavoritedToast', '已取消收藏'),
        );
      } catch (e) {
        message.error((e as Error).message || t('answer.favoriteFailed', '收藏失败'));
      }
    },
    [loggedIn, project?.mode, id, setFavorites, t],
  );

  const toggleMark = useCallback(
    (qId: string) => {
      const next = { ...marks };
      if (next[qId]) delete next[qId];
      else next[qId] = true;
      setMarks(next);
      writeMarks(id, next);
    },
    [marks, id, setMarks],
  );

  const marksProjectRef = useRef(id);
  useEffect(() => {
    if (marksProjectRef.current === id) return;
    marksProjectRef.current = id;
    setMarks(readMarks(id));
  }, [id, setMarks]);

  const markedCount = useMemo(
    () => visibleQuestions.filter((q) => marks[q.id]).length,
    [visibleQuestions, marks],
  );

  const markApi = useMemo<QuestionMarkApi>(
    () => ({
      isMarked: (qId: string) => Boolean(marks[qId]),
      toggle: toggleMark,
    }),
    [marks, toggleMark],
  );

  const favoriteApi = useMemo<QuestionFavoriteApi>(
    () => ({
      enabled: loggedIn === true && project?.setting?.examSetting?.favoriteEnabled !== false,
      showInline: !onePage,
      isFavorite: (qId: string) => favorites.has(qId),
      toggleFavorite: (schema) => void toggleFavorite(schema),
    }),
    [loggedIn, project?.setting?.examSetting?.favoriteEnabled, onePage, favorites, toggleFavorite],
  );

  const sheetGrouping = useMemo(
    () => groupAnswerSheetItems(visibleQuestions, (q) => q.type, (q) => Boolean(answered[q.id])),
    [visibleQuestions, answered],
  );

  const Sheet = (
    <AnswerSheetView
      items={visibleQuestions}
      grouping={sheetGrouping}
      mode={sheetViewMode}
      onModeChange={handleSheetViewModeChange}
      renderItem={(q, i) => {
        const cls = [
          answered[q.id] ? 'answered' : '',
          i === currentIndex && onePage ? 'current' : '',
          !answered[q.id] && requiredMap[q.id] ? 'missing' : '',
          marks[q.id] ? 'marked' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={q.id}
            className={cls}
            onClick={() => jumpTo(i)}
            disabled={passMode && i !== currentIndex}
            title={passMode && i !== currentIndex ? `${q.title}（闯关模式不能跳题）` : q.title}
          >
            {q.type === 'File' ? (
              <>
                <FileTextOutlined aria-hidden="true" />
                <span className="sk-sr-only">资料作答</span>
              </>
            ) : (
              dataNumberOffset(q.id) + 1
            )}
            {marks[q.id] && <span className="sk-sheet-mark" aria-hidden="true" />}
          </button>
        );
      }}
    />
  );

  return { toggleFavorite, toggleMark, markedCount, markApi, favoriteApi, Sheet };
}
