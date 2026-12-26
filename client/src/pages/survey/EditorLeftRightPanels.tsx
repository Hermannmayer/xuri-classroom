// 问卷/考试编辑器左栏（题型/大纲/主题）与右栏（快捷设置/题目属性）。
import type { MutableRefObject, ReactNode } from 'react';
import { Button, Space, Tabs, Tooltip } from 'antd';
import { GROUP_LABEL, QUESTION_META, type QuestionMeta } from '../../designer/defaults';
import { reorderChildren } from '../../designer/tree';
import PhonePreview, { DEVICE_H, DEVICE_W } from '../../designer/PhonePreview';
import type { RuleCopySource } from '../../designer/AttributePanel';
import type { ProjectSetting } from '../../schema/project';
import type { QuestionType, SurveySchema } from '../../schema/types';
import type { FlatQuestion } from '../../schema/flatten';
import type { AnswerValue } from '../../renderer/types';
import { OutlineList } from './editor/OutlinePanel';
import QuestionPropsPanel from './editor/QuestionPropsPanel';

const QUESTION_GROUPS = ['choice', 'input', 'common', 'structure'] as const;

export interface EditorLeftPaletteProps {
  isMobile: boolean;
  leftTab: 'palette' | 'outline' | 'theme';
  setLeftTab: (tab: 'palette' | 'outline' | 'theme') => void;
  survey: SurveySchema;
  setSurvey: (next: SurveySchema) => void;
  selectedId?: string;
  setSelectedId: (id?: string) => void;
  dragTypeRef: MutableRefObject<QuestionType | undefined>;
  dragMetaRef: MutableRefObject<QuestionMeta | undefined>;
  addQuestion: (meta: QuestionMeta) => void;
  handleRemove: (id: string) => void;
  handleMove: (id: string, dir: -1 | 1) => void;
  setBatchVisibleOpen: (open: boolean) => void;
  setThemeText: (val: { backgroundImage: string; headerImage: string }) => void;
  setThemeOpen: (open: boolean) => void;
}

export function EditorLeftPalette(props: EditorLeftPaletteProps) {
  const {
    isMobile,
    leftTab,
    setLeftTab,
    survey,
    setSurvey,
    selectedId,
    setSelectedId,
    dragTypeRef,
    dragMetaRef,
    addQuestion,
    handleRemove,
    handleMove,
    setBatchVisibleOpen,
    setThemeText,
    setThemeOpen,
  } = props;

  return (
    <div
      style={
        isMobile
          ? {
              width: '100%',
              border: '1px solid var(--bp-line)',
              background: 'var(--bp-panel-strong)',
              padding: 10,
            }
          : {
              width: 220,
              flex: '0 0 220px',
              border: '1px solid var(--bp-line)',
              background: 'var(--bp-panel-strong)',
              overflow: 'auto',
              padding: 10,
            }
      }
    >
      <Tabs
        size="small"
        activeKey={leftTab}
        onChange={(key) => setLeftTab(key as 'palette' | 'outline' | 'theme')}
        items={[
          {
            key: 'palette',
            label: '题目',
            children: (
              <div>
                {QUESTION_GROUPS.map((group) => (
                  <div key={group} style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 10, color: 'var(--bp-hint)', margin: '4px 0' }}>
                      {GROUP_LABEL[group]}
                    </div>
                    <Space wrap size={4}>
                      {QUESTION_META.filter((m) => m.group === group).map((m) => (
                        <Tooltip key={m.key ?? m.type} title={m.hint} placement="right" mouseEnterDelay={0.35}>
                          <Button
                            size="small"
                            draggable
                            onDragStart={(e) => {
                              dragTypeRef.current = m.type;
                              dragMetaRef.current = m;
                              e.dataTransfer.effectAllowed = 'copy';
                              try {
                                e.dataTransfer.setData('text/plain', m.type);
                              } catch {
                                /* 某些浏览器限制 setData，忽略 */
                              }
                            }}
                            onDragEnd={() => {
                              dragTypeRef.current = undefined;
                              dragMetaRef.current = undefined;
                            }}
                            onClick={() => addQuestion(m)}
                          >
                            {m.label}
                          </Button>
                        </Tooltip>
                      ))}
                    </Space>
                  </div>
                ))}
              </div>
            ),
          },
          {
            key: 'outline',
            label: '大纲',
            children: (
              <OutlineList
                root={survey}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onRemove={handleRemove}
                onMove={handleMove}
                onReorder={(parentId, from, to) => setSurvey(reorderChildren(survey, parentId, from, to))}
                onOpenBatchVisibility={() => setBatchVisibleOpen(true)}
              />
            ),
          },
          {
            key: 'theme',
            label: '主题',
            children: (
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.9 }}>
                <div>背景图：{survey.attribute?.backgroundImage ? '已设置' : '未设置'}</div>
                <div>页眉图：{survey.attribute?.headerImage ? '已设置' : '未设置'}</div>
                {survey.attribute?.headerImage && (
                  <img
                    src={survey.attribute.headerImage}
                    alt="页眉"
                    style={{ width: '100%', maxHeight: 80, objectFit: 'cover', marginTop: 8, border: '1px solid var(--bp-line)' }}
                  />
                )}
                <Button
                  block
                  style={{ marginTop: 10 }}
                  onClick={() => {
                    setThemeText({
                      backgroundImage: survey.attribute?.backgroundImage ?? '',
                      headerImage: survey.attribute?.headerImage ?? '',
                    });
                    setThemeOpen(true);
                  }}
                >
                  打开主题设置
                </Button>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

export interface EditorRightPropsPanelProps {
  id: string;
  isMobile: boolean;
  rightTab: 'quick' | 'question';
  setRightTab: (tab: 'quick' | 'question') => void;
  survey: SurveySchema;
  values: Record<string, AnswerValue>;
  setValues: (updater: (prev: Record<string, AnswerValue>) => Record<string, AnswerValue>) => void;
  displays: Record<string, boolean>;
  setting: ProjectSetting;
  scoringEnabled: boolean;
  canAi: boolean;
  selected?: SurveySchema;
  aiBefore: Record<string, { title: string; description?: string }>;
  candidateQuestions: FlatQuestion[];
  followingQuestions: FlatQuestion[];
  flatQuestions: FlatQuestion[];
  visibleRuleSources: RuleCopySource[];
  quickSwitch: (label: string, checked: boolean | undefined, onChange: (val: boolean) => void) => ReactNode;
  patchAnswerSetting: (patch: Partial<NonNullable<ProjectSetting['answerSetting']>>) => void;
  openScoreModal: () => void;
  openRequireModal: () => void;
  setBatchVisibleOpen: (open: boolean) => void;
  leaveTo: (path?: string) => Promise<void> | void;
  onPatchNode: (patch: Partial<SurveySchema>) => void;
  onPatchAttribute: (patch: Partial<NonNullable<SurveySchema['attribute']>>) => void;
  onPatchFileIds: (update: (ids: string[]) => string[]) => void;
  onOpenAiRewrite: (id: string) => void;
  onRestoreAiBefore: (id: string) => void;
}

export function EditorRightPropsPanel(props: EditorRightPropsPanelProps) {
  const {
    id,
    isMobile,
    rightTab,
    setRightTab,
    survey,
    values,
    setValues,
    displays,
    setting,
    scoringEnabled,
    canAi,
    selected,
    aiBefore,
    candidateQuestions,
    followingQuestions,
    flatQuestions,
    visibleRuleSources,
    quickSwitch,
    patchAnswerSetting,
    openScoreModal,
    openRequireModal,
    setBatchVisibleOpen,
    leaveTo,
    onPatchNode,
    onPatchAttribute,
    onPatchFileIds,
    onOpenAiRewrite,
    onRestoreAiBefore,
  } = props;

  return (
    <div
      style={
        isMobile
          ? {
              width: '100%',
              border: '1px solid var(--bp-line)',
              background: 'var(--bp-panel-strong)',
              padding: 12,
            }
          : {
              width: 340,
              flex: '0 0 340px',
              border: '1px solid var(--bp-line)',
              background: 'var(--bp-panel-strong)',
              overflow: 'auto',
              padding: 12,
            }
      }
    >
      <Tabs
        size="small"
        activeKey={rightTab}
        onChange={(key) => setRightTab(key as 'quick' | 'question')}
        items={[
          {
            key: 'quick',
            label: '快捷',
            children: (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 10,
                    letterSpacing: '0.16em',
                    color: 'var(--bp-text-soft)',
                    marginBottom: 6,
                  }}
                >
                  <span>DEVICE / 手机</span>
                  <span style={{ color: 'var(--bp-hint)' }}>
                    {DEVICE_W}×{DEVICE_H}
                  </span>
                </div>
                <PhonePreview
                  schema={survey}
                  values={values}
                  onChange={(qId, v) => setValues((prev) => ({ ...prev, [qId]: v }))}
                  displays={displays}
                />
                <hr className="bp-dim" style={{ margin: '14px 0 10px' }} />
                <div style={{ fontSize: 10, letterSpacing: '0.16em', color: 'var(--bp-text-soft)', marginBottom: 8 }}>
                  显示与答题
                </div>
                {quickSwitch('显示题目序号', setting.answerSetting?.questionNumber ?? true, (value) =>
                  patchAnswerSetting({ questionNumber: value }),
                )}
                {quickSwitch('显示进度条', setting.answerSetting?.progressBar, (value) =>
                  patchAnswerSetting({ progressBar: value }),
                )}
                {quickSwitch('自动暂存', setting.answerSetting?.autoSave, (value) =>
                  patchAnswerSetting({ autoSave: value }),
                )}
                {quickSwitch('一页一题', setting.answerSetting?.onePageOneQuestion, (value) =>
                  patchAnswerSetting({ onePageOneQuestion: value }),
                )}
                {quickSwitch('显示答题卡', setting.answerSetting?.answerSheetVisible, (value) =>
                  patchAnswerSetting({ answerSheetVisible: value }),
                )}
                <div style={{ fontSize: 10, letterSpacing: '0.16em', color: 'var(--bp-text-soft)', margin: '10px 0 8px' }}>
                  访问与权限
                </div>
                {quickSwitch('需要登录', setting.answerSetting?.loginRequired, (value) =>
                  patchAnswerSetting({ loginRequired: value }),
                )}
                <Space orientation="vertical" style={{ width: '100%', marginTop: 10 }}>
                  {scoringEnabled && (
                    <Button block onClick={openScoreModal}>
                      批量设置分值
                    </Button>
                  )}
                  <Button block onClick={openRequireModal}>
                    批量设置必填
                  </Button>
                  <Button block onClick={() => setBatchVisibleOpen(true)}>
                    批量设置显隐
                  </Button>
                  <Button block onClick={() => void leaveTo('/survey/' + id)}>
                    查看全部设置
                  </Button>
                  <Button block onClick={() => void leaveTo('/survey/' + id + '/print')}>
                    试卷打印
                  </Button>
                </Space>
              </div>
            ),
          },
          {
            key: 'question',
            label: '题目',
            children: (
              <QuestionPropsPanel
                projectId={id}
                selected={selected}
                canAi={canAi}
                aiBeforeSnapshot={Boolean(selected && aiBefore[selected.id])}
                scoringEnabled={scoringEnabled}
                candidateQuestions={candidateQuestions}
                followingQuestions={followingQuestions}
                flatQuestions={flatQuestions}
                visibleRuleSources={visibleRuleSources}
                onPatchNode={onPatchNode}
                onPatchAttribute={onPatchAttribute}
                onPatchFileIds={onPatchFileIds}
                onOpenAiRewrite={onOpenAiRewrite}
                onRestoreAiBefore={onRestoreAiBefore}
              />
            ),
          },
        ]}
      />
    </div>
  );
}
