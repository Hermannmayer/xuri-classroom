// 题库列表页面弹窗集合：随机练习、新建题库、编辑题库、授权、移动分类、标签抽屉与导出。
import { AutoComplete, Button, DatePicker, Drawer, Empty, Form, Input, InputNumber, Modal, Segmented, Space } from 'antd';
import type { FormInstance } from 'antd';
import GrantModal from './GrantModal';
import BatchRepoCategoryModal from './BatchRepoCategoryModal';
import RepoTagPanel from './RepoTagPanel';
import RepoExportModal, { type RepoExportTarget } from './RepoExportModal';

export interface RepoModalRow {
  id: string;
  name?: string;
  total?: number;
}

export function RepoListModals<T extends RepoModalRow>(props: {
  isMobile: boolean;
  randomRepo: T | null;
  setRandomRepo: (row: T | null) => void;
  submitRandom: () => void;
  getAvailableRandomTypes: (repo: T | null) => { type: string; label: string; total: number }[];
  applyRandomPreset: (n: number) => void;
  randomForm: FormInstance;
  createOpen: boolean;
  setCreateOpen: (open: boolean) => void;
  submitCreate: () => void;
  creating: boolean;
  createForm: FormInstance;
  categoryOptions: { value: string }[];
  renaming: T | null;
  setRenaming: (row: T | null) => void;
  submitRename: () => void;
  renameSaving: boolean;
  renameForm: FormInstance;
  batchGrantIds: string[];
  setBatchGrantIds: (ids: string[]) => void;
  setSelectedIds: (ids: string[]) => void;
  granting: T | null;
  setGranting: (row: T | null) => void;
  moveOpen: boolean;
  setMoveOpen: (open: boolean) => void;
  selectedIds: string[];
  refreshTree: () => void;
  onReload: () => void;
  tagOpen: boolean;
  setTagOpen: (open: boolean) => void;
  exportTarget: RepoExportTarget | null;
  setExportTarget: (target: RepoExportTarget | null) => void;
}) {
  const {
    isMobile,
    randomRepo,
    setRandomRepo,
    submitRandom,
    getAvailableRandomTypes,
    applyRandomPreset,
    randomForm,
    createOpen,
    setCreateOpen,
    submitCreate,
    creating,
    createForm,
    categoryOptions,
    renaming,
    setRenaming,
    submitRename,
    renameSaving,
    renameForm,
    batchGrantIds,
    setBatchGrantIds,
    setSelectedIds,
    granting,
    setGranting,
    moveOpen,
    setMoveOpen,
    selectedIds,
    refreshTree,
    onReload,
    tagOpen,
    setTagOpen,
    exportTarget,
    setExportTarget,
  } = props;

  return (
    <>
      <Modal
        title={`随机练习${randomRepo?.name ? `：${randomRepo.name}` : ''}`}
        open={Boolean(randomRepo)}
        onCancel={() => setRandomRepo(null)}
        onOk={submitRandom}
        okText="开始随机练习"
        cancelText="取消"
        width={520}
        destroyOnHidden
      >
        {(() => {
          const availableTypes = getAvailableRandomTypes(randomRepo);
          const repoTotal = Number(randomRepo?.total ?? 0);
          const presets = [10, 20, 50, 100].filter((n) => repoTotal <= 0 || n < repoTotal);
          return (
            <>
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
                仅展示本题库实际包含的题型；可点快捷题量一键分配，也可手动填写各题型数量（0 表示不抽）。
              </div>
              {availableTypes.length > 0 && (
                <Space size={6} wrap style={{ marginBottom: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>快捷填充：</span>
                  {presets.map((n) => (
                    <Button key={n} size="small" onClick={() => applyRandomPreset(n)}>
                      {n} 题
                    </Button>
                  ))}
                  {repoTotal > 0 && (
                    <Button size="small" onClick={() => applyRandomPreset(repoTotal)}>
                      全部（{repoTotal} 题）
                    </Button>
                  )}
                </Space>
              )}
              {availableTypes.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该题库暂无可练习的题目" />
              ) : (
                <Form form={randomForm} layout="vertical" preserve={false}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                    {availableTypes.map((item) => (
                      <Form.Item
                        key={item.type}
                        name={item.type}
                        label={item.total > 0 ? `${item.label}（共 ${item.total} 题）` : item.label}
                      >
                        <InputNumber
                          min={0}
                          max={item.total > 0 ? item.total : undefined}
                          precision={0}
                          style={{ width: '100%' }}
                          placeholder="0"
                        />
                      </Form.Item>
                    ))}
                  </div>
                </Form>
              )}
            </>
          );
        })()}
      </Modal>

      <Modal
        title="新建题库"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={submitCreate}
        confirmLoading={creating}
        okText="创建"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={createForm} layout="vertical" preserve={false}>
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, whitespace: true, message: '请填写题库名称' }]}
          >
            <Input placeholder="例如：安全生产题库" maxLength={120} />
          </Form.Item>
          <Form.Item
            name="category"
            label="分类"
            rules={[{ required: true, whitespace: true, message: '请填写题库分类' }]}
            extra="后端要求分类必填；可从左侧分类树选择，也可自由输入"
          >
            <AutoComplete allowClear options={categoryOptions} placeholder="例如：安全生产 / 安全生产/基础" />
          </Form.Item>
          <Form.Item name="mode" label="类型">
            <Segmented
              options={[
                { label: '考试', value: 'exam' },
                { label: '问卷', value: 'survey' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="window"
            label="全局开放时间"
            extra="班级窗口必须落在全局开放时间内；全局窗口是硬上限，班级老师只能收紧；留空=不限"
          >
            <DatePicker.RangePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="编辑题库"
        open={!!renaming}
        onCancel={() => setRenaming(null)}
        onOk={submitRename}
        confirmLoading={renameSaving}
        okText="确定"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={renameForm} layout="vertical" preserve={false}>
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, whitespace: true, message: '请填写名称' }]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="category" label="分类" extra="可从左侧分类树选择，也可自由输入">
            <AutoComplete allowClear options={categoryOptions} placeholder="例如：保育员 / 养老护理员 / 育婴员" />
          </Form.Item>
          <Form.Item name="tag" label="标签" extra="多个标签用英文逗号分隔">
            <Input maxLength={200} placeholder="例如：三级,重点,2025" />
          </Form.Item>
          <Form.Item
            name="window"
            label="全局开放时间"
            extra="班级窗口必须落在全局开放时间内；全局窗口是硬上限，班级老师只能收紧；留空=不限"
          >
            <DatePicker.RangePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>

      <GrantModal
        repoIds={batchGrantIds}
        open={batchGrantIds.length > 0}
        onClose={() => setBatchGrantIds([])}
        onChanged={() => {
          setBatchGrantIds([]);
          setSelectedIds([]);
          onReload();
        }}
      />
      <GrantModal
        repoId={granting?.id}
        repoName={granting?.name}
        open={Boolean(granting)}
        onClose={() => setGranting(null)}
        onChanged={onReload}
      />
      <BatchRepoCategoryModal
        open={moveOpen}
        ids={selectedIds}
        onCancel={() => setMoveOpen(false)}
        onDone={() => {
          setMoveOpen(false);
          setSelectedIds([]);
          refreshTree();
          onReload();
        }}
      />
      <Drawer
        open={tagOpen}
        onClose={() => setTagOpen(false)}
        width={isMobile ? '100%' : 720}
        title="标签管理"
        destroyOnHidden
      >
        <RepoTagPanel />
      </Drawer>

      <RepoExportModal target={exportTarget} onClose={() => setExportTarget(null)} />
    </>
  );
}
