// 答题页底部导航栏（一页一题 / 整卷交卷栏）与答题卡抽屉入口。
import type { ReactNode } from 'react';
import { Button, Drawer } from 'antd';
import { FlagFilled, FlagOutlined, MenuOutlined, StarFilled, StarOutlined } from '@ant-design/icons';
import type { SurveySchema } from '../../schema/types';
import { useI18n } from '../../i18n/I18nProvider';

export interface AnswerOnePageBarProps {
  isMobile: boolean;
  passMode: boolean;
  currentIndex: number;
  total: number;
  currentQuestion?: { id: string; schema: SurveySchema };
  marks: Record<string, boolean>;
  toggleMark: (id: string) => void;
  favoriteEnabled: boolean;
  favorites: Set<string>;
  toggleFavorite: (schema: SurveySchema) => Promise<void> | void;
  jumpTo: (index: number) => void;
  submitting: boolean;
  confirmSubmit: () => void;
  finishPassQuestion: (timeout: boolean) => void;
  advanceFrom: (id: string) => void;
}

export function AnswerOnePageBar(props: AnswerOnePageBarProps) {
  const {
    isMobile,
    passMode,
    currentIndex,
    total,
    currentQuestion,
    marks,
    toggleMark,
    favoriteEnabled,
    favorites,
    toggleFavorite,
    jumpTo,
    submitting,
    confirmSubmit,
    finishPassQuestion,
    advanceFrom,
  } = props;

  return (
    <div className="sk-onepage-bar">
      <Button
        size={isMobile ? 'middle' : 'large'}
        disabled={passMode || currentIndex <= 0}
        onClick={() => jumpTo(currentIndex - 1)}
        title={passMode ? '闯关模式不能回头修改已答过的题' : undefined}
        style={{ flexShrink: 0, paddingInline: isMobile ? 10 : undefined }}
      >
        上一题
      </Button>
      {currentQuestion && (
        <Button
          size={isMobile ? 'middle' : 'large'}
          className={marks[currentQuestion.id] ? 'sk-mark-btn marked' : 'sk-mark-btn'}
          icon={marks[currentQuestion.id] ? <FlagFilled /> : <FlagOutlined />}
          onClick={() => toggleMark(currentQuestion.id)}
          title={marks[currentQuestion.id] ? '已标记' : '标记'}
          style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
        >
          {!isMobile && (marks[currentQuestion.id] ? '已标记' : '标记')}
        </Button>
      )}
      {currentQuestion && favoriteEnabled && (
        <Button
          size={isMobile ? 'middle' : 'large'}
          className={favorites.has(currentQuestion.id) ? 'sk-mark-btn marked' : 'sk-mark-btn'}
          icon={favorites.has(currentQuestion.id) ? <StarFilled /> : <StarOutlined />}
          onClick={() => void toggleFavorite(currentQuestion.schema)}
          title={favorites.has(currentQuestion.id) ? '已收藏' : '收藏'}
          style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
        >
          {!isMobile && (favorites.has(currentQuestion.id) ? '已收藏' : '收藏')}
        </Button>
      )}
      <div
        style={{
          flex: '1 1 40px',
          minWidth: 40,
          textAlign: 'center',
          fontSize: 12,
          color: 'var(--bp-text-soft)',
          whiteSpace: 'nowrap',
        }}
      >
        {currentIndex + 1}/{total}
      </div>
      {currentIndex >= total - 1 ? (
        <Button
          type="primary"
          size={isMobile ? 'middle' : 'large'}
          loading={submitting}
          onClick={confirmSubmit}
          style={{ flexShrink: 0, paddingInline: isMobile ? 12 : undefined }}
        >
          提交
        </Button>
      ) : (
        <Button
          type="primary"
          size={isMobile ? 'middle' : 'large'}
          onClick={() => {
            if (passMode) finishPassQuestion(false);
            else if (currentQuestion) advanceFrom(currentQuestion.id);
          }}
          style={{ flexShrink: 0, paddingInline: isMobile ? 12 : undefined }}
        >
          下一题
        </Button>
      )}
    </div>
  );
}

export function AnswerSheetAndFooterBar(props: {
  showSheet: boolean;
  setSheetOpen: (open: boolean) => void;
  sheetOpen: boolean;
  isMobile: boolean;
  Sheet: ReactNode;
  answeredCount: number;
  total: number;
  markedCount: number;
  onePage: boolean;
  examLocked: boolean;
  showSubmit: boolean;
  submitting: boolean;
  unansweredRequiredCount: number;
  confirmSubmit: () => void;
}) {
  const { t } = useI18n();
  const {
    showSheet,
    setSheetOpen,
    sheetOpen,
    isMobile,
    Sheet,
    answeredCount,
    total,
    markedCount,
    onePage,
    examLocked,
    showSubmit,
    submitting,
    unansweredRequiredCount,
    confirmSubmit,
  } = props;

  return (
    <>
      {showSheet && (
        <button
          type="button"
          className="sk-sheet-fab"
          onClick={() => setSheetOpen(true)}
          aria-label={t('answer.openSheet', '打开答题卡')}
        >
          <MenuOutlined style={{ fontSize: 15 }} />
          <span className="sk-sheet-fab-label">{t('answer.sheetShort', '题卡')}</span>
          <span className="sk-sheet-fab-count">
            {answeredCount}/{total}
          </span>
          {markedCount > 0 && <span className="sk-sheet-fab-dot" aria-hidden="true" />}
        </button>
      )}

      <Drawer
        title={
          markedCount > 0
            ? t('answer.sheetTitleMarked', { count: markedCount }, `答题卡 · 已标记 ${markedCount} 题`)
            : t('answer.sheetTitle', '答题卡')
        }
        placement="right"
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        size={isMobile ? '82vw' : 320}
      >
        {Sheet}
        <div style={{ marginTop: 14, fontSize: 12, color: 'var(--bp-text-soft)' }}>
          {t(
            'answer.answeredProgress',
            { answered: answeredCount, total },
            `已答 ${answeredCount} / ${total}`,
          )}
        </div>
      </Drawer>

      {!onePage && (
        <div className="sk-answer-bar" style={examLocked ? { pointerEvents: 'none', opacity: 0.55 } : undefined}>
          <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              {t(
                'answer.footerProgress',
                { total, answered: answeredCount },
                `共 ${total} 题 · 已答 ${answeredCount}`,
              )}
              {unansweredRequiredCount
                ? t(
                    'answer.footerUnansweredRequired',
                    { count: unansweredRequiredCount },
                    ` · 必填未答 ${unansweredRequiredCount}`,
                  )
                : ''}
            </span>
            <div style={{ flex: 1 }} />
            {examLocked ? (
              <Button size="large" disabled>
                {t('answer.autoSubmitted', '已自动交卷')}
              </Button>
            ) : showSubmit ? (
              <Button type="primary" size="large" loading={submitting} onClick={confirmSubmit}>
                {t('answer.submit', '提交')}
              </Button>
            ) : (
              <Button size="large" disabled>
                {t('answer.continueAnswering', '继续答题…')}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
