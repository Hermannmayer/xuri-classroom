// 问卷/考试编辑器顶部工具栏（移动端精简栏 + 桌面端完整栏）。
import { Button, Dropdown, Input, Segmented, Space, Tooltip } from 'antd';
import {
  ArrowLeftOutlined,
  AuditOutlined,
  BgColorsOutlined,
  CodeOutlined,
  DownOutlined,
  DownloadOutlined,
  EyeOutlined,
  ImportOutlined,
  MoreOutlined,
  PrinterOutlined,
  RedoOutlined,
  RobotOutlined,
  SaveOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { ProjectSetting } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { ImportFormat } from '../../api/import';
import type { ProjectExportTarget } from '../../features/project/ProjectExportModal';
import EditorDiagnostics from './editor/EditorDiagnostics';

export interface EditorToolbarProps {
  id: string;
  isMobile: boolean;
  name: string;
  setName: (name: string) => void;
  setting: ProjectSetting;
  dirty: boolean;
  saving: boolean;
  publishing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canAi: boolean;
  scoringEnabled: boolean;
  survey: SurveySchema;
  mobilePane: 'canvas' | 'palette' | 'props';
  setMobilePane: (pane: 'canvas' | 'palette' | 'props') => void;
  undo: () => void;
  redo: () => void;
  save: () => void;
  publish: () => void;
  share: () => Promise<void> | void;
  leaveTo: (path?: string) => Promise<void> | void;
  openAnswerPreview: () => Promise<void> | void;
  openAiCheck: () => void;
  openImport: (whole: boolean, formats: ImportFormat[]) => void;
  setAiOpen: (open: boolean) => void;
  setBankOpen: (open: boolean) => void;
  setSelectedId: (id: string) => void;
  setRightTab: (tab: 'quick' | 'question') => void;
  setThemeText: (val: { backgroundImage: string; headerImage: string }) => void;
  setThemeOpen: (open: boolean) => void;
  setJsonText: (val: string) => void;
  setJsonOpen: (open: boolean) => void;
  setExportTarget: (target: ProjectExportTarget | null) => void;
}

export function EditorToolbar(props: EditorToolbarProps) {
  const {
    id,
    isMobile,
    name,
    setName,
    setting,
    dirty,
    saving,
    publishing,
    canUndo,
    canRedo,
    canAi,
    scoringEnabled,
    survey,
    mobilePane,
    setMobilePane,
    undo,
    redo,
    save,
    publish,
    share,
    leaveTo,
    openAnswerPreview,
    openAiCheck,
    openImport,
    setAiOpen,
    setBankOpen,
    setSelectedId,
    setRightTab,
    setThemeText,
    setThemeOpen,
    setJsonText,
    setJsonOpen,
    setExportTarget,
  } = props;

  if (isMobile) {
    return (
      <>
        <div
          className="sk-editor-toolbar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-toolbar)',
            padding: '6px 8px',
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            variant="borderless"
            style={{ flex: 1, minWidth: 60, fontWeight: 600 }}
            placeholder="问卷/考试名称"
          />
          {dirty && (
            <span className="bp-tag" style={{ borderColor: 'var(--bp-orange)', color: 'var(--bp-orange)', fontSize: 10 }}>
              未保存
            </span>
          )}
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'preview', icon: <EyeOutlined />, label: '预览答题页' },
                { key: 'undo', icon: <UndoOutlined />, label: '撤销', disabled: !canUndo },
                { key: 'redo', icon: <RedoOutlined />, label: '重做', disabled: !canRedo },
                { type: 'divider' },
                { key: 'publish', label: setting.status === 1 ? '暂停发布' : setting.mode === 'survey' ? '发布问卷' : '发布考试' },
                { key: 'setting', label: '项目设置' },
                { key: 'report', label: '统计报表' },
                { key: 'share', label: '复制分享链接' },
                { type: 'divider' },
                { key: 'bank', label: '从题库抽题' },
                { key: 'theme', icon: <BgColorsOutlined />, label: '主题设置' },
                { key: 'json', icon: <CodeOutlined />, label: '查看/编辑 JSON' },
                { key: 'print', icon: <PrinterOutlined />, label: '试卷打印' },
                { key: 'export', icon: <DownloadOutlined />, label: '导出文件' },
              ],
              onClick: ({ key }) => {
                if (key === 'preview') void openAnswerPreview();
                else if (key === 'undo') undo();
                else if (key === 'redo') redo();
                else if (key === 'publish') publish();
                else if (key === 'setting') void leaveTo('/survey/' + id);
                else if (key === 'report') void leaveTo('/survey/' + id + '/report');
                else if (key === 'share') void share();
                else if (key === 'bank') setBankOpen(true);
                else if (key === 'theme') {
                  setThemeText({
                    backgroundImage: survey.attribute?.backgroundImage ?? '',
                    headerImage: survey.attribute?.headerImage ?? '',
                  });
                  setThemeOpen(true);
                } else if (key === 'json') {
                  setJsonText(JSON.stringify(survey, null, 2));
                  setJsonOpen(true);
                } else if (key === 'print') void leaveTo('/survey/' + id + '/print');
                else if (key === 'export') setExportTarget({ id, name, mode: setting.mode === 'survey' ? 'survey' : 'exam' });
              },
            }}
          >
            <Button size="small" icon={<MoreOutlined />} aria-label="更多操作" />
          </Dropdown>
          <Button size="small" type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
            保存
          </Button>
        </div>
        <Segmented
          block
          value={mobilePane}
          onChange={(v) => setMobilePane(v as 'canvas' | 'palette' | 'props')}
          options={[
            { value: 'canvas', label: '画布' },
            { value: 'palette', label: '题型 / 大纲' },
            { value: 'props', label: '题目属性' },
          ]}
        />
      </>
    );
  }

  return (
    <div
      className="sk-editor-toolbar"
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        rowGap: 8,
        gap: 12,
        border: '1px solid var(--bp-line)',
        background: 'var(--bp-toolbar)',
        padding: '8px 12px',
      }}
    >
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => void leaveTo()} />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        variant="borderless"
        style={{ width: 240, fontWeight: 600, letterSpacing: '0.04em' }}
        placeholder="问卷/考试名称"
      />
      <span className="bp-tag">{setting.status === 1 ? '已发布' : '草稿'}</span>
      {dirty && (
        <span className="bp-tag" style={{ borderColor: 'var(--bp-orange)', color: 'var(--bp-orange)' }}>
          未保存
        </span>
      )}
      <Space size={2} style={{ marginLeft: 8 }}>
        <Button size="small" type="text" style={{ background: 'var(--bp-selected-bg)', color: 'var(--bp-selected-text)' }}>
          编辑
        </Button>
        <Button size="small" type="text" onClick={() => void leaveTo('/survey/' + id)}>
          设置
        </Button>
        <Button size="small" type="text" onClick={() => void leaveTo('/survey/' + id + '/report')}>
          统计
        </Button>
        <Button size="small" type="text" onClick={() => void share()}>
          分享
        </Button>
      </Space>
      <div style={{ flex: 1 }} />
      <Tooltip title="撤销 (Ctrl+Z)">
        <Button icon={<UndoOutlined />} disabled={!canUndo} onClick={undo} />
      </Tooltip>
      <Tooltip title="重做 (Ctrl+Y)">
        <Button icon={<RedoOutlined />} disabled={!canRedo} onClick={redo} />
      </Tooltip>
      <EditorDiagnostics
        survey={survey}
        scoringEnabled={scoringEnabled}
        onSelect={(nodeId) => {
          setSelectedId(nodeId);
          setRightTab('question');
        }}
      />
      <Button icon={<EyeOutlined />} onClick={() => void openAnswerPreview()}>
        预览
      </Button>

      {canAi && (
        <>
          <Button icon={<RobotOutlined />} onClick={() => setAiOpen(true)}>
            AI 组卷
          </Button>
          <Tooltip title="试卷质检：查重复题、缺分值、缺答案、难度分布与考点覆盖">
            <Button icon={<AuditOutlined />} onClick={openAiCheck}>
              AI 质检
            </Button>
          </Tooltip>
        </>
      )}
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'bank', label: '从题库抽题' },
            { key: 'whole-word', label: '整份试卷（Word）' },
            { key: 'text', label: '批量导入题目（文本）' },
            { key: 'excel', label: '批量导入题目（Excel）' },
            { key: 'word', label: '批量导入题目（Word）' },
            { key: 'json', label: '从 JSON 导入试卷（保留大题）' },
            { key: 'ai', label: 'AI 智能导入（Word/PDF/Excel/图片）' },
          ],
          onClick: ({ key }) => {
            if (key === 'bank') setBankOpen(true);
            else if (key === 'ai') openImport(false, ['ai']);
            else if (key === 'whole-word') openImport(true, ['word']);
            else if (key === 'text') openImport(false, ['text']);
            else if (key === 'excel') openImport(false, ['excel']);
            else if (key === 'word') openImport(false, ['word']);
            else if (key === 'json') openImport(true, ['json']);
          },
        }}
      >
        <Button icon={<ImportOutlined />}>
          导入 <DownOutlined />
        </Button>
      </Dropdown>
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'theme', icon: <BgColorsOutlined />, label: '主题设置' },
            { key: 'json', icon: <CodeOutlined />, label: '查看/编辑 JSON' },
            { key: 'print', icon: <PrinterOutlined />, label: '试卷打印' },
            { key: 'export', icon: <DownloadOutlined />, label: '导出文件' },
          ],
          onClick: ({ key }) => {
            if (key === 'theme') {
              setThemeText({
                backgroundImage: survey.attribute?.backgroundImage ?? '',
                headerImage: survey.attribute?.headerImage ?? '',
              });
              setThemeOpen(true);
            } else if (key === 'json') {
              setJsonText(JSON.stringify(survey, null, 2));
              setJsonOpen(true);
            } else if (key === 'print') {
              void leaveTo('/survey/' + id + '/print');
            } else if (key === 'export') {
              setExportTarget({ id, name, mode: setting.mode === 'survey' ? 'survey' : 'exam' });
            }
          },
        }}
      >
        <Button icon={<MoreOutlined />}>更多</Button>
      </Dropdown>
      <Button type="primary" ghost loading={publishing} onClick={publish}>
        {setting.status === 1 ? '已发布' : setting.mode === 'survey' ? '发布问卷' : '发布考试'}
      </Button>
      <Tooltip title="保存 (Ctrl+S)">
        <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
          保存
        </Button>
      </Tooltip>
    </div>
  );
}
