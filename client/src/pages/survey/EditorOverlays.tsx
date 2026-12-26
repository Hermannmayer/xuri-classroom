// 问卷/考试编辑器弹窗、抽屉与右键菜单统一挂载容器。
import type { Dispatch, SetStateAction } from 'react';
import { Dropdown } from 'antd';
import { CopyOutlined, DeleteOutlined, DownOutlined, EditOutlined, ThunderboltOutlined, UpOutlined } from '@ant-design/icons';
import { DATA_TYPES, type SurveySchema } from '../../schema/types';
import { flattenSchema, type FlatQuestion } from '../../schema/flatten';
import { findNode } from '../../designer/tree';
import type { ImportFormat } from '../../api/import';
import ImportWizard, { type ImportSubmitPayload } from '../../features/import/ImportWizard';
import ProjectExportModal, { type ProjectExportTarget } from '../../features/project/ProjectExportModal';
import BankPickModal from './BankPickModal';
import AiPaperModal from './ai/AiPaperModal';
import AiPaperCheckDrawer from './ai/AiPaperCheckDrawer';
import AiRewriteDrawer from './ai/AiRewriteDrawer';
import BatchVisibilityModal from './editor/BatchVisibilityModal';
import EditorThemeDrawer from './editor/EditorThemeDrawer';
import type { ScoreGroup } from './editor/OutlinePanel';
import { EditorModals } from './EditorModals';

export interface EditorOverlaysProps {
  id: string;
  name: string;
  isMobile: boolean;
  canAi: boolean;
  survey: SurveySchema;
  setSurvey: Dispatch<SetStateAction<SurveySchema>>;
  setSelectedId: (id?: string) => void;
  flatQuestions: FlatQuestion[];
  questionNumberById: Map<string, number>;
  batchVisibleOpen: boolean;
  setBatchVisibleOpen: (open: boolean) => void;
  applyBatchVisibleRule: (targetIds: string[], rule: unknown) => void;
  jsonOpen: boolean;
  setJsonOpen: (open: boolean) => void;
  jsonText: string;
  setJsonText: (text: string) => void;
  scoreOpen: boolean;
  setScoreOpen: (open: boolean) => void;
  applyTypeScores: () => void;
  allScoreSelected: boolean;
  scoreGroups: ScoreGroup[];
  scoreSelected: Record<string, boolean>;
  setScoreSelected: Dispatch<SetStateAction<Record<string, boolean>>>;
  scoreValue: number;
  setScoreValue: (val: number) => void;
  requireOpen: boolean;
  setRequireOpen: (open: boolean) => void;
  applyRequired: () => void;
  requireSelected: Record<string, boolean>;
  setRequireSelected: Dispatch<SetStateAction<Record<string, boolean>>>;
  requireValue: boolean;
  setRequireValue: (val: boolean) => void;
  previewOpen: boolean;
  setPreviewOpen: (open: boolean) => void;
  aiOpen: boolean;
  setAiOpen: (open: boolean) => void;
  handleAiAdopt: (nodes: SurveySchema[]) => void;
  aiCheckOpen: boolean;
  setAiCheckOpen: (open: boolean) => void;
  aiRewriteId?: string;
  setAiRewriteId: (id?: string) => void;
  handleAiRewriteAdopt: (text: string) => void;
  clearAiParam: () => void;
  bankOpen: boolean;
  setBankOpen: (open: boolean) => void;
  handleBankPick: (nodes: SurveySchema[]) => void;
  importOpen: boolean;
  setImportOpen: (open: boolean) => void;
  importFormats: ImportFormat[];
  importWhole: boolean;
  importGroups: { id: string; title: string }[];
  handleImportSubmit: (payload: ImportSubmitPayload) => Promise<void>;
  exportTarget: ProjectExportTarget | null;
  setExportTarget: (target: ProjectExportTarget | null) => void;
  themeOpen: boolean;
  setThemeOpen: (open: boolean) => void;
  themeText: { backgroundImage: string; headerImage: string };
  setThemeText: Dispatch<SetStateAction<{ backgroundImage: string; headerImage: string }>>;
  uploadThemeImage: (file: File, field: 'backgroundImage' | 'headerImage') => Promise<void>;
  contextMenu: { id: string; x: number; y: number } | null;
  setContextMenu: (menu: { id: string; x: number; y: number } | null) => void;
  contextAiTarget: boolean;
  handleContextAction: (key: string) => void;
}

export function EditorOverlays(props: EditorOverlaysProps) {
  const {
    id,
    name,
    isMobile,
    canAi,
    survey,
    setSurvey,
    setSelectedId,
    flatQuestions,
    questionNumberById,
    batchVisibleOpen,
    setBatchVisibleOpen,
    applyBatchVisibleRule,
    jsonOpen,
    setJsonOpen,
    jsonText,
    setJsonText,
    scoreOpen,
    setScoreOpen,
    applyTypeScores,
    allScoreSelected,
    scoreGroups,
    scoreSelected,
    setScoreSelected,
    scoreValue,
    setScoreValue,
    requireOpen,
    setRequireOpen,
    applyRequired,
    requireSelected,
    setRequireSelected,
    requireValue,
    setRequireValue,
    previewOpen,
    setPreviewOpen,
    aiOpen,
    setAiOpen,
    handleAiAdopt,
    aiCheckOpen,
    setAiCheckOpen,
    aiRewriteId,
    setAiRewriteId,
    handleAiRewriteAdopt,
    clearAiParam,
    bankOpen,
    setBankOpen,
    handleBankPick,
    importOpen,
    setImportOpen,
    importFormats,
    importWhole,
    importGroups,
    handleImportSubmit,
    exportTarget,
    setExportTarget,
    themeOpen,
    setThemeOpen,
    themeText,
    setThemeText,
    uploadThemeImage,
    contextMenu,
    setContextMenu,
    contextAiTarget,
    handleContextAction,
  } = props;

  return (
    <>
      <BatchVisibilityModal
        open={batchVisibleOpen}
        survey={survey}
        flatQuestions={flatQuestions}
        onClose={() => setBatchVisibleOpen(false)}
        onApply={applyBatchVisibleRule as never}
      />

      <EditorModals
        id={id}
        name={name}
        isMobile={isMobile}
        jsonOpen={jsonOpen}
        setJsonOpen={setJsonOpen}
        jsonText={jsonText}
        setJsonText={setJsonText}
        setSurvey={setSurvey}
        setSelectedId={setSelectedId}
        scoreOpen={scoreOpen}
        setScoreOpen={setScoreOpen}
        applyTypeScores={applyTypeScores}
        allScoreSelected={allScoreSelected}
        scoreGroups={scoreGroups}
        scoreSelected={scoreSelected}
        setScoreSelected={setScoreSelected}
        scoreValue={scoreValue}
        setScoreValue={setScoreValue}
        requireOpen={requireOpen}
        setRequireOpen={setRequireOpen}
        applyRequired={applyRequired}
        requireSelected={requireSelected}
        setRequireSelected={setRequireSelected}
        requireValue={requireValue}
        setRequireValue={setRequireValue}
        previewOpen={previewOpen}
        setPreviewOpen={setPreviewOpen}
      />

      {canAi && (
        <AiPaperModal
          open={aiOpen}
          projectId={id}
          onAdopt={handleAiAdopt as never}
          onClose={() => {
            setAiOpen(false);
            clearAiParam();
          }}
        />
      )}

      {canAi && (
        <AiPaperCheckDrawer
          open={aiCheckOpen}
          projectId={id}
          onLocate={(questionId) => setSelectedId(questionId)}
          questionNumberOf={(questionId) => questionNumberById.get(questionId)}
          onClose={() => {
            setAiCheckOpen(false);
            clearAiParam();
          }}
        />
      )}

      {canAi && (
        <AiRewriteDrawer
          open={Boolean(aiRewriteId)}
          projectId={id}
          questionId={aiRewriteId}
          title={aiRewriteId ? findNode(survey, aiRewriteId)?.title : undefined}
          type={aiRewriteId ? findNode(survey, aiRewriteId)?.type : undefined}
          onAdopt={handleAiRewriteAdopt}
          onClose={() => {
            setAiRewriteId(undefined);
            clearAiParam();
          }}
        />
      )}

      <BankPickModal
        open={bankOpen}
        excludeIds={flattenSchema(survey)
          .filter((node) => DATA_TYPES.has(node.type))
          .map((node) => node.id)}
        onClose={() => setBankOpen(false)}
        onPick={handleBankPick as never}
      />

      <ImportWizard
        open={importOpen}
        target="paper"
        formats={importFormats}
        wholePaper={importWhole}
        groups={importGroups}
        onClose={() => setImportOpen(false)}
        onSubmit={handleImportSubmit}
      />

      <ProjectExportModal target={exportTarget} onClose={() => setExportTarget(null)} />

      <EditorThemeDrawer
        open={themeOpen}
        onClose={() => setThemeOpen(false)}
        survey={survey}
        setSurvey={setSurvey}
        themeText={themeText}
        setThemeText={setThemeText}
        uploadThemeImage={uploadThemeImage as never}
        flatQuestions={flatQuestions}
        onSelectQuestion={setSelectedId}
      />

      <Dropdown
        open={Boolean(contextMenu)}
        onOpenChange={(open) => {
          if (!open) setContextMenu(null);
        }}
        trigger={[]}
        menu={{
          items: [
            { key: 'edit', label: '编辑属性', icon: <EditOutlined /> },
            { key: 'copy', label: '复制一份', icon: <CopyOutlined /> },
            ...(contextAiTarget ? [{ key: 'ai', label: 'AI 优化题干', icon: <ThunderboltOutlined /> }] : []),
            { type: 'divider' },
            { key: 'up', label: '上移', icon: <UpOutlined /> },
            { key: 'down', label: '下移', icon: <DownOutlined /> },
            { type: 'divider' },
            { key: 'delete', label: '删除', icon: <DeleteOutlined />, danger: true },
          ],
          onClick: ({ key }) => handleContextAction(key),
        }}
      >
        <span
          style={{
            position: 'fixed',
            left: contextMenu?.x ?? 0,
            top: contextMenu?.y ?? 0,
            width: 1,
            height: 1,
            pointerEvents: 'none',
          }}
        />
      </Dropdown>
    </>
  );
}
