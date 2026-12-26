// 项目列表页弹窗集合：新建/导入、组卷、文件夹授权、批量设置、导出、复制与重命名。
import { Alert, AutoComplete, Form, Input, Modal, Segmented } from 'antd';
import type { FormInstance } from 'antd';
import type { ProjectMode, ProjectView } from '../../api';
import ImportWizard, { type ImportSubmitPayload } from '../import/ImportWizard';
import ComposePanel from '../compose/ComposePage';
import BatchSettingModal from './BatchSettingModal';
import FolderAuthModal from './FolderAuthModal';
import ProjectExportModal from './ProjectExportModal';
import ProjectCopyModal, { type ProjectCopyTarget } from './ProjectCopyModal';

export interface ProjectListModalsProps {
  createOpen: boolean;
  setCreateOpen: (open: boolean) => void;
  submitCreate: () => void;
  creating: boolean;
  createMode: ProjectMode | undefined;
  createSource: string | undefined;
  createName: string | undefined;
  createForm: FormInstance;
  categoryOptions: string[];
  handleImportCreate: (payload: ImportSubmitPayload) => Promise<void>;
  composeCtx: { open: boolean; name: string; category?: string; parentId?: string };
  setComposeCtx: (updater: (ctx: { open: boolean; name: string; category?: string; parentId?: string }) => { open: boolean; name: string; category?: string; parentId?: string }) => void;
  onRefresh: () => void;
  folderAuth: ProjectView | null;
  setFolderAuth: (row: ProjectView | null) => void;
  canPartner: boolean;
  batchSettingOpen: boolean;
  setBatchSettingOpen: (open: boolean) => void;
  selectedProjects: ProjectView[];
  setSelectedKeys: (keys: string[]) => void;
  exportTarget: ProjectView | null;
  setExportTarget: (row: ProjectView | null) => void;
  copyTarget: ProjectCopyTarget | null;
  setCopyTarget: (row: ProjectCopyTarget | null) => void;
  copyFolders: { id: string; name: string }[];
  navigate: (to: string) => void;
  renaming: ProjectView | null;
  setRenaming: (row: ProjectView | null) => void;
  submitRename: () => void;
  renameSaving: boolean;
  renameForm: FormInstance;
}

export function ProjectListModals(props: ProjectListModalsProps) {
  const {
    createOpen,
    setCreateOpen,
    submitCreate,
    creating,
    createMode,
    createSource,
    createName,
    createForm,
    categoryOptions,
    handleImportCreate,
    composeCtx,
    setComposeCtx,
    onRefresh,
    folderAuth,
    setFolderAuth,
    canPartner,
    batchSettingOpen,
    setBatchSettingOpen,
    selectedProjects,
    setSelectedKeys,
    exportTarget,
    setExportTarget,
    copyTarget,
    setCopyTarget,
    copyFolders,
    navigate,
    renaming,
    setRenaming,
    submitRename,
    renameSaving,
    renameForm,
  } = props;

  return (
    <>
      <Modal
        title="新建"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={submitCreate}
        confirmLoading={creating}
        okText={createMode === 'exam' && createSource === 'compose' ? '下一步' : '创建'}
        cancelText="取消"
        destroyOnHidden
        width={createMode === 'exam' && createSource === 'import' ? 'min(980px, 96vw)' : 'min(560px, 94vw)'}
        footer={createMode === 'exam' && createSource === 'import' ? null : undefined}
        styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      >
        <Form form={createForm} layout="vertical" preserve={false}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请填写名称' }]}>
            <Input placeholder="例如：2026 年第一季度安全培训考试" maxLength={120} />
          </Form.Item>
          <Form.Item name="mode" label="类型" rules={[{ required: true }]}>
            <Segmented
              options={[
                { label: '考试', value: 'exam' },
                { label: '问卷', value: 'survey' },
              ]}
            />
          </Form.Item>
          {createMode === 'survey' ? (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              title="问卷：适合收集、调研、报名"
              description="默认不判分；有回收上限、截止时间、匿名/登录和选项统计。需要成绩、排名、考试控制请选考试。"
            />
          ) : (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              title="考试：适合测验、考核、练习"
              description="默认计分；支持限时、切屏、排名、成绩单、补考和正确率分析。"
            />
          )}
          <Form.Item name="category" label="分类" extra="可自由输入；留空表示未分类">
            <AutoComplete
              allowClear
              placeholder="例如：保育员 / 养老护理员 / 育婴员"
              options={categoryOptions.map((name) => ({ value: name }))}
            />
          </Form.Item>
          {createMode === 'exam' && (
            <Form.Item name="source" label="新建方式">
              <Segmented
                options={[
                  { label: '空白新建', value: 'blank' },
                  { label: '从题库组卷', value: 'compose' },
                  { label: '导入试卷', value: 'import' },
                ]}
              />
            </Form.Item>
          )}
          {createMode === 'exam' && createSource === 'import' && (
            <div style={{ marginTop: -4 }}>
              <ImportWizard
                embedded
                open={createOpen}
                target="paper"
                formats={['word', 'excel', 'text', 'json', 'ai']}
                paperName={(createName || '').trim() || '未命名试卷'}
                onClose={() => setCreateOpen(false)}
                onSubmit={handleImportCreate}
              />
            </div>
          )}
        </Form>
      </Modal>

      <ComposePanel
        open={composeCtx.open}
        initialName={composeCtx.name}
        category={composeCtx.category}
        parentId={composeCtx.parentId}
        onClose={() => setComposeCtx((ctx) => ({ ...ctx, open: false }))}
        onCreated={onRefresh}
      />

      <FolderAuthModal
        open={Boolean(folderAuth)}
        folderId={folderAuth?.id}
        folderName={folderAuth?.name}
        canManage={canPartner}
        onClose={() => setFolderAuth(null)}
      />

      <BatchSettingModal
        open={batchSettingOpen}
        projects={selectedProjects}
        onCancel={() => setBatchSettingOpen(false)}
        onUpdated={() => {
          setBatchSettingOpen(false);
          setSelectedKeys([]);
          onRefresh();
        }}
      />

      <ProjectExportModal target={exportTarget} onClose={() => setExportTarget(null)} />

      <ProjectCopyModal
        target={copyTarget}
        categories={categoryOptions}
        folders={copyFolders}
        onClose={() => setCopyTarget(null)}
        onCopied={(created, openEditor) => {
          setCopyTarget(null);
          if (openEditor && created?.id) {
            navigate(`/survey/${created.id}/edit`);
          } else {
            onRefresh();
          }
        }}
      />

      <Modal
        title="重命名"
        open={!!renaming}
        onCancel={() => setRenaming(null)}
        onOk={submitRename}
        confirmLoading={renameSaving}
        okText="确定"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={renameForm} layout="vertical" preserve={false}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请填写名称' }]}>
            <Input maxLength={120} />
          </Form.Item>
          {renaming?.mode !== 'folder' && (
            <Form.Item name="category" label="分类" extra="可自由输入；留空表示未分类">
              <AutoComplete
                allowClear
                placeholder="例如：保育员 / 养老护理员 / 育婴员"
                options={categoryOptions.map((name) => ({ value: name }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </>
  );
}
