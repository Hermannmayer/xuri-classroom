// 问卷/考试编辑器中间画布区：选中操作栏、拖拽排序与 SchemaRenderer 渲染。
import type { MutableRefObject } from 'react';
import { Button, Card, Space } from 'antd';
import { CopyOutlined, DeleteOutlined, DownOutlined, EditOutlined, ImportOutlined, UpOutlined } from '@ant-design/icons';
import SchemaRenderer from '../../renderer/SchemaRenderer';
import type { AnswerValue } from '../../renderer/types';
import { createQuestion, createQuestionFromMeta, type QuestionMeta } from '../../designer/defaults';
import { findParent, insertNode, moveBefore } from '../../designer/tree';
import type { QuestionType, SurveySchema } from '../../schema/types';
import { PALETTE_TYPES } from './editor/OutlinePanel';

export interface EditorCanvasCardProps {
  isMobile: boolean;
  canvasRef: MutableRefObject<HTMLDivElement | null>;
  survey: SurveySchema;
  setSurvey: (next: SurveySchema) => void;
  values: Record<string, AnswerValue>;
  setValues: (updater: (prev: Record<string, AnswerValue>) => Record<string, AnswerValue>) => void;
  preview: boolean;
  displays: Record<string, boolean>;
  selectedId?: string;
  selected?: SurveySchema;
  setSelectedId: (id?: string) => void;
  setRightTab: (tab: 'quick' | 'question') => void;
  setMobilePane: (pane: 'canvas' | 'palette' | 'props') => void;
  setContextMenu: (menu: { id: string; x: number; y: number } | null) => void;
  setImportOpen: (open: boolean) => void;
  handleContextAction: (key: string, targetId?: string) => void;
  dragFromRef: MutableRefObject<string | undefined>;
  dragTypeRef: MutableRefObject<QuestionType | undefined>;
  dragMetaRef: MutableRefObject<QuestionMeta | undefined>;
}

export function EditorCanvasCard(props: EditorCanvasCardProps) {
  const {
    isMobile,
    canvasRef,
    survey,
    setSurvey,
    values,
    setValues,
    preview,
    displays,
    selectedId,
    selected,
    setSelectedId,
    setRightTab,
    setMobilePane,
    setContextMenu,
    setImportOpen,
    handleContextAction,
    dragFromRef,
    dragTypeRef,
    dragMetaRef,
  } = props;

  return (
    <Card
      style={{
        flex: 1,
        minWidth: 0,
        overflow: isMobile ? 'visible' : 'auto',
        border: '1px solid var(--bp-line)',
        background: 'var(--bp-panel-soft)',
      }}
      styles={{ body: { padding: isMobile ? 12 : 20 } }}
    >
      {selectedId && selected && (
        <div
          style={{
            maxWidth: 760,
            marginBottom: 12,
            padding: '6px 10px',
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontSize: 12,
              color: 'var(--bp-text-soft)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: 320,
            }}
          >
            已选中：{selected.title || selected.type}
          </span>
          <Space size={4} wrap>
            {isMobile && (
              <Button
                size="small"
                type="primary"
                ghost
                icon={<EditOutlined />}
                onClick={() => {
                  setRightTab('question');
                  setMobilePane('props');
                }}
              >
                属性
              </Button>
            )}
            <Button size="small" icon={<UpOutlined />} onClick={() => handleContextAction('up', selectedId)}>
              上移
            </Button>
            <Button size="small" icon={<DownOutlined />} onClick={() => handleContextAction('down', selectedId)}>
              下移
            </Button>
            <Button size="small" icon={<CopyOutlined />} onClick={() => handleContextAction('copy', selectedId)}>
              复制
            </Button>
            <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleContextAction('delete', selectedId)}>
              删除
            </Button>
          </Space>
        </div>
      )}
      <div
        ref={canvasRef}
        className="sk-canvas"
        style={{ maxWidth: 760 }}
        onMouseDown={(e) => {
          const el = (e.target as HTMLElement).closest('[data-qid]');
          setSelectedId(el ? el.getAttribute('data-qid') ?? undefined : undefined);
        }}
        onClick={(e) => {
          if (dragFromRef.current) return;
          const el = (e.target as HTMLElement).closest('[data-qid]');
          if (el) setSelectedId(el.getAttribute('data-qid') ?? undefined);
        }}
        onContextMenu={(e) => {
          if (window.matchMedia('(max-width: 767.98px)').matches) return;
          const el = (e.target as HTMLElement).closest('[data-qid]');
          if (!el) return;
          e.preventDefault();
          const targetId = el.getAttribute('data-qid');
          if (targetId) setContextMenu({ id: targetId, x: e.clientX, y: e.clientY });
        }}
        onDragStart={(e) => {
          const el = (e.target as HTMLElement).closest('[data-qid]');
          if (!el) return;
          dragTypeRef.current = undefined;
          dragFromRef.current = el.getAttribute('data-qid') ?? undefined;
          e.dataTransfer.effectAllowed = 'move';
          try {
            e.dataTransfer.setData('text/plain', dragFromRef.current ?? '');
          } catch {
            /* 某些浏览器限制 setData，忽略 */
          }
        }}
        onDragOver={(e) => {
          if (
            dragFromRef.current ||
            dragTypeRef.current ||
            e.dataTransfer.types.includes('text/plain')
          ) {
            e.preventDefault();
            e.dataTransfer.dropEffect = dragFromRef.current ? 'move' : 'copy';
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          let raw = '';
          try {
            raw = e.dataTransfer.getData('text/plain');
          } catch {
            /* 忽略受限浏览器的 getData */
          }
          const droppedMeta = dragMetaRef.current;
          const droppedType =
            dragTypeRef.current ??
            (PALETTE_TYPES.has(raw as QuestionType) ? (raw as QuestionType) : undefined);
          const toEl = (e.target as HTMLElement).closest('[data-qid]');
          const to = toEl?.getAttribute('data-qid');
          const from = dragFromRef.current;
          dragFromRef.current = undefined;
          dragTypeRef.current = undefined;
          dragMetaRef.current = undefined;

          if (droppedType) {
            const node = droppedMeta ? createQuestionFromMeta(droppedMeta) : createQuestion(droppedType);
            if (to) {
              const parent = findParent(survey, to);
              const index = parent?.children?.findIndex((child) => child.id === to) ?? -1;
              setSurvey(
                index >= 0
                  ? insertNode(survey, parent?.id, node, index + 1)
                  : insertNode(survey, undefined, node),
              );
            } else {
              setSurvey(insertNode(survey, undefined, node));
            }
            setSelectedId(node.id);
            return;
          }

          if (to && from && from !== to) setSurvey(moveBefore(survey, from, to));
        }}
        onDragEnd={() => {
          window.setTimeout(() => {
            dragFromRef.current = undefined;
            dragTypeRef.current = undefined;
          }, 0);
        }}
      >
        {survey.children?.length ? (
          <SchemaRenderer
            schema={survey}
            values={values}
            onChange={(qId, v) => setValues((prev) => ({ ...prev, [qId]: v }))}
            mode={preview ? 'preview' : 'edit'}
            displays={preview ? displays : undefined}
          />
        ) : (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--bp-text-soft)', fontSize: 12 }}>
            <div style={{ fontSize: 14, marginBottom: 6 }}>还没有题目</div>
            <div style={{ marginBottom: 14 }}>可以手动添加，也可以把现成的题目文本导进来</div>
            <Space>
              <Button type="primary" icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>
                导入题目（文本）
              </Button>
              <span>或从左侧题型面板点击添加</span>
            </Space>
          </div>
        )}
      </div>
    </Card>
  );
}
