import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Spin,
  Segmented,
  Select,
  Space,
  Switch,
  Tabs,
  Table,
  Tag,
} from 'antd';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useTheme } from '../../theme/ThemeProvider';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import QRCode from 'qrcode';
import { copyText } from '../../utils/clipboard';
import { get, getWithPagination, post } from '../../api';
import type { ProjectMode, ProjectView } from '../../api';
import LinkAction from '../../components/LinkAction';
import MobileBatchBar from '../../components/MobileBatchBar';
import TableScrollRegion from '../../components/TableScrollRegion';
import ClassAnswersDrawer from './ClassAnswersDrawer';
import ClassFilesPanel from './ClassFilesPanel';
import ResourcePickerModal from '../../components/ResourcePickerModal';
import ProjectBriefDrawer from './ProjectBriefDrawer';


interface RepoView {
  id: string;
  name?: string;
  mode?: string;
  isPractice?: boolean;
}

interface ProjectTreeNode {
  id: string;
  name?: string;
  mode?: ProjectMode;
  children?: ProjectTreeNode[];
}


type ResourceKind = 'project' | 'repo' | 'file';


interface ClassResource {
  id: string;
  classId?: string;
  className?: string;
  resourceType?: string;
  resourceId?: string;
  shareToken?: string;
  settings?: ClassResourceSetting;
  resourceName?: string;
  resourceMode?: ProjectMode;

  status?: number | null;

  startAt?: string | number;
  endAt?: string | number;
  globalStartAt?: string | number;
  globalEndAt?: string | number;
  assignedBy?: string;
  assignedByName?: string;
  answerCount?: number;

  effectiveStatus?: 'CLOSED' | 'NOT_STARTED' | 'OPEN' | 'ENDED';
}

type TriState = 'inherit' | 'yes' | 'no';

interface ProjectSettingOverrideDto {
  answerSetting?: {
    onePageOneQuestion?: boolean | null;
    autoNextAfterAnswer?: boolean | null;
    answerSheetVisible?: boolean | null;
    progressBar?: boolean | null;
    questionNumber?: boolean | null;
    autoSave?: boolean | null;
    copyEnabled?: boolean | null;
    loginRequired?: boolean | null;
    answererNameRequired?: boolean | null;
    wechatOnly?: boolean | null;
    wechatUserInfo?: boolean | null;
    password?: string | null;
    clearPassword?: boolean | null;
    maxAnswers?: number | null;
    defaultLocale?: string | null;
    loginLimit?: { limitNum?: number | null; limitFreq?: string | null } | null;
  };
  examSetting?: {
    scoringEnabled?: boolean | null;
    exerciseMode?: boolean | null;
    passMode?: boolean | null;
    passModePerSeconds?: number | null;
    randomOrder?: boolean | null;
    minSubmitMinutes?: number | null;
    maxSubmitMinutes?: number | null;
    maxSwitchScreenTimes?: number | null;
    rankingEnabled?: boolean | null;
    favoriteEnabled?: boolean | null;
  };
  submittedSetting?: {
    answerAnalysis?: boolean | null;
    transcriptVisible?: boolean | null;
    rankVisible?: boolean | null;
    enableUpdate?: boolean | null;
    redirectUrl?: string | null;
  };
}

interface ClassResourceSetting {
  extraAttempts?: number | null;
  answerAnalysis?: boolean | null;
  practiceEnabled?: boolean | null;
  source?: 'MANUAL' | 'SCHEDULE';
  scheduleAccessMode?: string;
  scheduleItemId?: string;
  scheduleTitle?: string;
  lessonDate?: string;
  projectSettingOverride?: ProjectSettingOverrideDto | null;
}

interface WindowValues {
  window?: [Dayjs | null, Dayjs | null] | null;
  status?: boolean;
  extraAttempts?: number | null;
  answerAnalysis?: TriState;
  practiceEnabled?: boolean;
  source?: 'MANUAL' | 'SCHEDULE';
  scheduleAccessMode?: string;
  scheduleTitle?: string;
  lessonDate?: string;
  // 答题交互覆写
  ov_onePageOneQuestion?: TriState;
  ov_autoNextAfterAnswer?: TriState;
  ov_answerSheetVisible?: TriState;
  ov_progressBar?: TriState;
  ov_questionNumber?: TriState;
  ov_autoSave?: TriState;
  ov_copyEnabled?: TriState;
  ov_loginRequired?: TriState;
  ov_answererNameRequired?: TriState;
  ov_wechatOnly?: TriState;
  ov_password?: string;
  ov_clearPassword?: boolean;
  ov_maxAnswers?: number | null;
  ov_loginLimitNum?: number | null;
  ov_defaultLocale?: string;
  // 考试与防作弊覆写
  ov_scoringEnabled?: TriState;
  ov_exerciseMode?: TriState;
  ov_passMode?: TriState;
  ov_passModePerSeconds?: number | null;
  ov_randomOrder?: TriState;
  ov_minSubmitMinutes?: number | null;
  ov_maxSubmitMinutes?: number | null;
  ov_maxSwitchScreenTimes?: number | null;
  ov_rankingEnabled?: TriState;
  ov_favoriteEnabled?: TriState;
  // 交卷后展示覆写
  ov_transcriptVisible?: TriState;
  ov_rankVisible?: TriState;
  ov_enableUpdate?: TriState;
  ov_redirectUrl?: string;
}

const TRI_OPTIONS = [
  { label: '继承全局', value: 'inherit' },
  { label: '本班开启', value: 'yes' },
  { label: '本班关闭', value: 'no' },
];

const toTri = (val?: boolean | null): TriState =>
  val === true ? 'yes' : val === false ? 'no' : 'inherit';

const fromTri = (val?: TriState): boolean | null =>
  val === 'yes' ? true : val === 'no' ? false : null;

function buildProjectSettingOverride(values: WindowValues): ProjectSettingOverrideDto | null {
  const answerSetting = {
    onePageOneQuestion: fromTri(values.ov_onePageOneQuestion),
    autoNextAfterAnswer: fromTri(values.ov_autoNextAfterAnswer),
    answerSheetVisible: fromTri(values.ov_answerSheetVisible),
    progressBar: fromTri(values.ov_progressBar),
    questionNumber: fromTri(values.ov_questionNumber),
    autoSave: fromTri(values.ov_autoSave),
    copyEnabled: fromTri(values.ov_copyEnabled),
    loginRequired: fromTri(values.ov_loginRequired),
    answererNameRequired: fromTri(values.ov_answererNameRequired),
    wechatOnly: fromTri(values.ov_wechatOnly),
    password: values.ov_password?.trim() || null,
    clearPassword: values.ov_clearPassword ? true : null,
    maxAnswers: values.ov_maxAnswers ?? null,
    defaultLocale: values.ov_defaultLocale?.trim() || null,
    loginLimit:
      values.ov_loginLimitNum && values.ov_loginLimitNum > 0
        ? { limitNum: values.ov_loginLimitNum, limitFreq: 'none' }
        : null,
  };
  const examSetting = {
    scoringEnabled: fromTri(values.ov_scoringEnabled),
    exerciseMode: fromTri(values.ov_exerciseMode),
    passMode: fromTri(values.ov_passMode),
    passModePerSeconds: values.ov_passModePerSeconds ?? null,
    randomOrder: fromTri(values.ov_randomOrder),
    minSubmitMinutes: values.ov_minSubmitMinutes ?? null,
    maxSubmitMinutes: values.ov_maxSubmitMinutes ?? null,
    maxSwitchScreenTimes: values.ov_maxSwitchScreenTimes ?? null,
    rankingEnabled: fromTri(values.ov_rankingEnabled),
    favoriteEnabled: fromTri(values.ov_favoriteEnabled),
  };
  const submittedSetting = {
    answerAnalysis: fromTri(values.answerAnalysis),
    transcriptVisible: fromTri(values.ov_transcriptVisible),
    rankVisible: fromTri(values.ov_rankVisible),
    enableUpdate: fromTri(values.ov_enableUpdate),
    redirectUrl: values.ov_redirectUrl?.trim() || null,
  };
  const hasAny =
    Object.values(answerSetting).some((v) => v !== null) ||
    Object.values(examSetting).some((v) => v !== null) ||
    Object.values(submittedSetting).some((v) => v !== null);
  return hasAny ? { answerSetting, examSetting, submittedSetting } : null;
}

function defaultOverrideFormFields(ov?: ProjectSettingOverrideDto | null, legacyAnalysis?: boolean | null): Partial<WindowValues> {
  const a = ov?.answerSetting;
  const e = ov?.examSetting;
  const s = ov?.submittedSetting;
  return {
    answerAnalysis: toTri(s?.answerAnalysis ?? legacyAnalysis),
    ov_onePageOneQuestion: toTri(a?.onePageOneQuestion),
    ov_autoNextAfterAnswer: toTri(a?.autoNextAfterAnswer),
    ov_answerSheetVisible: toTri(a?.answerSheetVisible),
    ov_progressBar: toTri(a?.progressBar),
    ov_questionNumber: toTri(a?.questionNumber),
    ov_autoSave: toTri(a?.autoSave),
    ov_copyEnabled: toTri(a?.copyEnabled),
    ov_loginRequired: toTri(a?.loginRequired),
    ov_answererNameRequired: toTri(a?.answererNameRequired),
    ov_wechatOnly: toTri(a?.wechatOnly),
    ov_password: a?.password ?? '',
    ov_clearPassword: Boolean(a?.clearPassword),
    ov_maxAnswers: a?.maxAnswers ?? undefined,
    ov_loginLimitNum: a?.loginLimit?.limitNum ?? undefined,
    ov_defaultLocale: a?.defaultLocale ?? '',
    ov_scoringEnabled: toTri(e?.scoringEnabled),
    ov_exerciseMode: toTri(e?.exerciseMode),
    ov_passMode: toTri(e?.passMode),
    ov_passModePerSeconds: e?.passModePerSeconds ?? undefined,
    ov_randomOrder: toTri(e?.randomOrder),
    ov_minSubmitMinutes: e?.minSubmitMinutes ?? undefined,
    ov_maxSubmitMinutes: e?.maxSubmitMinutes ?? undefined,
    ov_maxSwitchScreenTimes: e?.maxSwitchScreenTimes ?? undefined,
    ov_rankingEnabled: toTri(e?.rankingEnabled),
    ov_favoriteEnabled: toTri(e?.favoriteEnabled),
    ov_transcriptVisible: toTri(s?.transcriptVisible),
    ov_rankVisible: toTri(s?.rankVisible),
    ov_enableUpdate: toTri(s?.enableUpdate),
    ov_redirectUrl: s?.redirectUrl ?? '',
  };
}

function renderExamOverrideTabs() {
  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
    gap: '4px 12px',
  };
  return (
    <Tabs
      size="small"
      items={[
        {
          key: 'basic',
          label: '开放与补考',
          children: (
            <>
              <Form.Item name="window" label="本班开放窗口">
                <DatePicker.RangePicker
                  showTime={{ format: 'HH:mm' }}
                  format="YYYY-MM-DD HH:mm"
                  allowEmpty={[true, true]}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <div style={gridStyle}>
                <Form.Item name="status" label="本班开放状态" valuePropName="checked">
                  <Switch checkedChildren="开放" unCheckedChildren="关闭" />
                </Form.Item>
                <Form.Item name="extraAttempts" label="额外补考次数">
                  <InputNumber min={0} max={20} precision={0} style={{ width: '100%' }} placeholder="0（不额外增加）" />
                </Form.Item>
              </div>
            </>
          ),
        },
        {
          key: 'answer',
          label: '答题交互',
          children: (
            <div style={gridStyle}>
              <Form.Item name="ov_onePageOneQuestion" label="一页一题">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_autoNextAfterAnswer" label="选完自动下一题">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_answerSheetVisible" label="显示答题卡">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_progressBar" label="显示答题进度条">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_questionNumber" label="显示题号">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_autoSave" label="自动暂存答案">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_copyEnabled" label="允许复制题目">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_loginRequired" label="必须登录作答">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_answererNameRequired" label="匿名必填姓名">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_wechatOnly" label="仅限微信作答">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_loginLimitNum" label="单人作答次数上限">
                <InputNumber min={1} max={999} precision={0} style={{ width: '100%' }} placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_maxAnswers" label="最大回收份数">
                <InputNumber min={1} max={100000} precision={0} style={{ width: '100%' }} placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_password" label="本班专属作答密码">
                <Input placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_clearPassword" label="本班免作答密码" valuePropName="checked">
                <Switch checkedChildren="免密" unCheckedChildren="不清除" />
              </Form.Item>
            </div>
          ),
        },
        {
          key: 'exam',
          label: '考试与防作弊',
          children: (
            <div style={gridStyle}>
              <Form.Item name="ov_exerciseMode" label="练习模式（边做边看解析）">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_scoringEnabled" label="开启自动计分">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_randomOrder" label="题目/选项乱序">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_maxSubmitMinutes" label="考试限时（分钟）">
                <InputNumber min={1} max={600} precision={0} style={{ width: '100%' }} placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_minSubmitMinutes" label="最短交卷时长（分钟）">
                <InputNumber min={0} max={300} precision={0} style={{ width: '100%' }} placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_maxSwitchScreenTimes" label="防切屏最大次数">
                <InputNumber min={0} max={99} precision={0} style={{ width: '100%' }} placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_passMode" label="闯关模式">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_passModePerSeconds" label="闯关单题倒计时（秒）">
                <InputNumber min={5} max={600} precision={0} style={{ width: '100%' }} placeholder="留空=继承全局" />
              </Form.Item>
              <Form.Item name="ov_rankingEnabled" label="开启成绩排名">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_favoriteEnabled" label="允许学员收藏题目">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
            </div>
          ),
        },
        {
          key: 'submitted',
          label: '交卷后展示',
          children: (
            <div style={gridStyle}>
              <Form.Item name="answerAnalysis" label="交卷后查看解析">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_transcriptVisible" label="交卷后显示成绩单">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_rankVisible" label="交卷后显示排名">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_enableUpdate" label="允许交卷后修改答卷">
                <Select options={TRI_OPTIONS} />
              </Form.Item>
              <Form.Item name="ov_redirectUrl" label="交卷后跳转 URL">
                <Input placeholder="留空=继承全局" />
              </Form.Item>
            </div>
          ),
        },
      ]}
    />
  );
}

interface AssignValues extends WindowValues {
  resourceIds?: string[];
}

const EFFECTIVE_META: Record<string, { label: string; color: string }> = {
  CLOSED: { label: '已关闭', color: 'default' },
  NOT_STARTED: { label: '未开始', color: 'blue' },
  OPEN: { label: '进行中', color: 'success' },
  ENDED: { label: '已结束', color: 'warning' },
};

const MODE_META: Partial<Record<ProjectMode, { label: string; color: string }>> = {
  exam: { label: '考试', color: 'orange' },
  survey: { label: '问卷', color: 'blue' },
};

/** 题库的类型文案：练习库优先，其次按 mode 显示考试/问卷 */
function repoTypeLabel(repo: RepoView) {
  if (repo.isPractice) return '练习库';
  if (repo.mode === 'exam') return '考试';
  if (repo.mode === 'survey') return '问卷';
  return '题库';
}

function rangeText(start?: string | number, end?: string | number, emptyLabel = '不限') {
  if (!start && !end) {
    return <span style={{ color: 'var(--bp-text-soft)' }}>{emptyLabel}</span>;
  }
  const fmt = (value?: string | number) =>
    value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '不限';
  return `${fmt(start)} ~ ${fmt(end)}`;
}

function isForbidden(error: unknown) {
  return (error as { code?: number } | undefined)?.code === 403;
}

/** 班级资源面板：考试/问卷（project）、题库（repo）与资料（file）三类 */
export default function ClassResourcesPanel({
  classId,
  manageable,
}: {
  classId: string;

  manageable: boolean;
}) {
  const { message } = App.useApp();
  const navigate = useNavigate();

  const [kind, setKind] = useState<ResourceKind>('project');
  const [rows, setRows] = useState<ClassResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [forbidden, setForbidden] = useState(false);

  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [projectLoading, setProjectLoading] = useState(false);
  const [repos, setRepos] = useState<RepoView[]>([]);
  const [repoLoading, setRepoLoading] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkRow, setLinkRow] = useState<ClassResource>();
  const [linkToken, setLinkToken] = useState<string>('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkQr, setLinkQr] = useState<string>();
  const [answersRow, setAnswersRow] = useState<ClassResource>();
  const [repoAnswersRow, setRepoAnswersRow] = useState<ClassResource>();

  const [briefRow, setBriefRow] = useState<ClassResource>();
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchForm] = Form.useForm<WindowValues>();
  const [assignSaving, setAssignSaving] = useState(false);
  const [assignForm] = Form.useForm<AssignValues>();

  const [editing, setEditing] = useState<ClassResource | null>(null);
  const isMobile = useIsMobile();
  const [editSaving, setEditSaving] = useState(false);
  const [editForm] = Form.useForm<WindowValues>();

  const load = useCallback(async () => {
    if (!classId) {
      setRows([]);
      return;
    }
    if (kind === 'file') {
      setRows([]);
      setLoadError(undefined);
      return;
    }
    setLoading(true);
    setLoadError(undefined);
    try {
      const list = await get<ClassResource[]>('/api/teaching/classes/resources', {
        deptId: classId,
        resourceType: kind,
      });
      setRows(Array.isArray(list) ? list : []);
      setForbidden(false);
    } catch (e) {
      if (isForbidden(e)) {
        setForbidden(true);
        setLoadError(undefined);
        setRows([]);
        return;
      }
      const text = (e as Error).message || '读取班级资源失败';
      setLoadError(text);
      message.error(text);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [classId, kind, message]);

  useEffect(() => {
    void load();
  }, [load]);


  useEffect(() => {
    setRows([]);
    setProjects([]);
    setRepos([]);
    setForbidden(false);
    setAssignOpen(false);
    setEditing(null);
  }, [kind]);

  /** 已分配的项目：添加时禁用，避免重复分配 */
  const assignedIds = useMemo(
    () => new Set(rows.map((row) => row.resourceId).filter(Boolean) as string[]),
    [rows],
  );

  /** 当前类型的可选项：project=考试/问卷，repo=题库 */
  const resourceOptions = useMemo(() => {
    if (kind === 'project') {
      return projects
        .filter((project) => project.mode !== 'folder')
        .map((project) => {
          const meta = project.mode ? MODE_META[project.mode] : undefined;
          return {
            value: project.id,
            label: `${project.name || '(未命名)'}（${meta?.label ?? '项目'}）`,
            disabled: assignedIds.has(project.id),
          };
        });
    }
    return repos.map((repo) => ({
      value: repo.id,
      label: `${repo.name || '(未命名题库)'}（${repoTypeLabel(repo)}）`,
      disabled: assignedIds.has(repo.id),
    }));
  }, [kind, projects, repos, assignedIds]);

  const optionLoading = kind === 'project' ? projectLoading : repoLoading;

  const loadProjects = useCallback(async () => {
    setProjectLoading(true);
    try {

      const tree = await get<ProjectTreeNode[]>('/api/project/tree');
      const flat: ProjectView[] = [];
      const walk = (nodes: ProjectTreeNode[]) => {
        for (const node of nodes ?? []) {
          if (node.mode && node.mode !== 'folder') {
            flat.push({ id: node.id, name: node.name, mode: node.mode } as ProjectView);
          }
          walk(node.children ?? []);
        }
      };
      walk(Array.isArray(tree) ? tree : []);
      setProjects(flat);
    } catch (e) {
      message.error((e as Error).message);
      setProjects([]);
    } finally {
      setProjectLoading(false);
    }
  }, [message]);

  const loadRepos = useCallback(async () => {
    setRepoLoading(true);
    try {
      const res = await getWithPagination<RepoView>('/api/repo/list', { current: 1, pageSize: 200 });
      const list = Array.isArray(res?.data) ? res.data : [];

      setRepos(list.filter((repo) => Boolean(repo?.id)));
    } catch (e) {
      message.error((e as Error).message);
      setRepos([]);
    } finally {
      setRepoLoading(false);
    }
  }, [message]);


  useEffect(() => {
    if (!assignOpen) return;
    assignForm.resetFields();
    assignForm.setFieldsValue({ status: true, resourceIds: [] });
    if (kind === 'project') void loadProjects();
    else void loadRepos();
  }, [assignOpen, kind, assignForm, loadProjects, loadRepos]);


  useEffect(() => {
    if (!editing) return;
    editForm.setFieldsValue({
      window:
        editing.startAt || editing.endAt
          ? [editing.startAt ? dayjs(editing.startAt) : null, editing.endAt ? dayjs(editing.endAt) : null]
          : undefined,
      status: editing.status !== 0,
      extraAttempts: editing.settings?.extraAttempts ?? undefined,
      practiceEnabled: editing.settings?.practiceEnabled !== false,
      ...defaultOverrideFormFields(editing.settings?.projectSettingOverride, editing.settings?.answerAnalysis),
    });
  }, [editing, editForm]);

  const submitAssign = async () => {
    if (!classId || assignSaving) return;
    let values: AssignValues;
    try {
      values = await assignForm.validateFields();
    } catch {
      return;
    }
    const ids = values.resourceIds ?? [];
    if (ids.length === 0) {
      message.warning(kind === 'repo' ? '请选择要分配的题库' : '请选择要分配的考试或问卷');
      return;
    }
    const [from, to] = values.window ?? [];
    setAssignSaving(true);
    try {
      await post('/api/teaching/classes/resources/assign', {
        classId,
        resourceType: kind,
        resourceIds: ids,

        startAt: from ? from.valueOf() : null,
        endAt: to ? to.valueOf() : null,
        status: values.status === false ? 0 : 1,
      });
      message.success('已分配 ' + ids.length + ' 个' + (kind === 'repo' ? '题库' : '考试/问卷'));
      setAssignOpen(false);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setAssignSaving(false);
    }
  };

  const openBatch = () => {
    if (!selectedResourceIds.length) return;
    batchForm.resetFields();
    batchForm.setFieldsValue({ status: true, practiceEnabled: true, ...defaultOverrideFormFields(null, null) });
    setBatchOpen(true);
  };

  const submitBatch = async () => {
    if (!selectedResourceIds.length || batchSaving) return;
    let values: WindowValues;
    try {
      values = await batchForm.validateFields();
    } catch {
      return;
    }
    const [from, to] = values.window ?? [];
    setBatchSaving(true);
    try {
      for (const id of selectedResourceIds) {
        await post('/api/teaching/classes/resources/update', {
          id,
          startAt: from ? from.valueOf() : null,
          endAt: to ? to.valueOf() : null,
          status: values.status === false ? 0 : 1,
          settings:
            kind === 'repo'
              ? { practiceEnabled: values.practiceEnabled !== false }
              : {
                  extraAttempts: values.extraAttempts ?? null,
                  answerAnalysis: fromTri(values.answerAnalysis),
                  projectSettingOverride: buildProjectSettingOverride(values),
                },
        });
      }
      message.success('已批量更新 ' + selectedResourceIds.length + ' 项');
      setBatchOpen(false);
      setSelectedResourceIds([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBatchSaving(false);
    }
  };

  const removeBatch = async () => {
    if (!selectedResourceIds.length) return;
    try {
      for (const id of selectedResourceIds) {
        await post('/api/teaching/classes/resources/delete', { id });
      }
      message.success('已移除 ' + selectedResourceIds.length + ' 项');
      setSelectedResourceIds([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const submitEdit = async () => {
    if (!editing || editSaving) return;
    let values: WindowValues;
    try {
      values = await editForm.validateFields();
    } catch {
      return;
    }
    const [from, to] = values.window ?? [];
    setEditSaving(true);
    try {
      await post('/api/teaching/classes/resources/update', {
        id: editing.id,
        startAt: from ? from.valueOf() : null,
        endAt: to ? to.valueOf() : null,
        status: values.status === false ? 0 : 1,
        settings:
          kind === 'repo'
            ? { practiceEnabled: values.practiceEnabled !== false }
            : {
                extraAttempts: values.extraAttempts ?? null,
                answerAnalysis: fromTri(values.answerAnalysis),
                projectSettingOverride: buildProjectSettingOverride(values),
              },
      });
      message.success('已保存班级设置');
      setEditing(null);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setEditSaving(false);
    }
  };

  const remove = async (row: ClassResource) => {
    try {
      await post('/api/teaching/classes/resources/delete', { id: row.id });
      message.success('已移除「' + (row.resourceName || (kind === 'repo' ? '该题库' : '该考试/问卷')) + '」');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const openClassLink = async (row: ClassResource) => {
    setLinkRow(row);
    setLinkOpen(true);
    setLinkLoading(true);
    setLinkToken(row.shareToken || '');
    try {
      const res = await post<{ token: string }>('/api/teaching/classes/resources/link', {
        classId: row.classId || classId,
        resourceId: row.resourceId,
      });
      setLinkToken(res?.token || '');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLinkLoading(false);
    }
  };

  const classLink = linkRow?.resourceId && linkToken
    ? window.location.origin + '/s/' + linkRow.resourceId + '?classToken=' + encodeURIComponent(linkToken)
    : '';

  const { themeId, mode } = useTheme();

  useEffect(() => {
    if (!classLink) {
      setLinkQr(undefined);
      return;
    }
    let alive = true;
    const styles = getComputedStyle(document.documentElement);
    const hexPattern = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
    const darkRaw = styles.getPropertyValue('--xuri-text-primary').trim();
    const lightRaw = styles.getPropertyValue('--xuri-bg-elevated').trim();
    const dark = hexPattern.test(darkRaw) ? darkRaw : (mode === 'dark' ? '#ffffff' : '#111827');
    const light = hexPattern.test(lightRaw) ? lightRaw : (mode === 'dark' ? '#1b3352' : '#ffffff');
    QRCode.toDataURL(classLink, { width: 360, margin: 1, color: { dark, light } })
      .then((url) => { if (alive) setLinkQr(url); })
      .catch(() => { if (alive) setLinkQr(undefined); });
    return () => { alive = false; };
  }, [classLink, themeId, mode]);

  const columns: ColumnsType<ClassResource> = [
    {
      title: '名称',
      dataIndex: 'resourceName',
      ellipsis: true,
      render: (value: string | undefined, row: ClassResource) => {
        const text = value || '—';

        if (kind === 'repo' || !row.resourceId) return text;
        return (
          <Space size={6} wrap>
            <LinkAction title="查看试卷速览" onClick={() => setBriefRow(row)}>
              {text}
            </LinkAction>
            {row.settings?.source === 'SCHEDULE' && (
              <Tag color="cyan" style={{ marginInlineEnd: 0 }}>
                课表联动{row.settings.lessonDate ? ` · ${row.settings.lessonDate}` : ''}
              </Tag>
            )}
          </Space>
        );
      },
    },
    {
      title: '类型',
      dataIndex: 'resourceMode',
      width: 84,
      render: (mode?: ProjectMode) => {
        if (kind === 'repo') return <Tag color="purple">题库</Tag>;
        const meta = mode ? MODE_META[mode] : undefined;
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? '—'}</Tag>;
      },
    },
    {
      title: '状态',
      dataIndex: 'effectiveStatus',
      width: 96,
      render: (status?: string) => {
        const meta = status ? EFFECTIVE_META[status] : undefined;
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? '—'}</Tag>;
      },
    },
    {
      title: '本班窗口',
      key: 'window',
      width: 210,
      render: (_: unknown, row: ClassResource) => rangeText(row.startAt, row.endAt, '继承全局'),
    },
    {
      title: '全局窗口',
      key: 'globalWindow',
      width: 210,
      render: (_: unknown, row: ClassResource) => rangeText(row.globalStartAt, row.globalEndAt, '不限'),
    },
    {
      title: kind === 'repo' ? '练习数' : '答卷数',
      dataIndex: 'answerCount',
      width: 90,
      render: (value?: number) => (kind === 'repo' ? `${value ?? 0} 次` : `${value ?? 0} 份`),
    },
    ...(manageable
      ? [
          {
            title: '操作',
            key: 'ops',
            width: 310,
            render: (_: unknown, row: ClassResource) => (
              <Space size={9} wrap>
                {kind === 'project' && (
                  <LinkAction
                    onClick={() =>
                      navigate(
                        '/survey/' +
                          row.resourceId +
                          '/report?classId=' +
                          encodeURIComponent(row.classId || classId) +
                          '&className=' +
                          encodeURIComponent(row.className || ''),
                      )
                    }
                  >
                    数据分析
                  </LinkAction>
                )}
                {kind === 'project' && (
                  <LinkAction onClick={() => setAnswersRow(row)}>查看答卷</LinkAction>
                )}


                {kind === 'project' ? (
                  <LinkAction


                    onClick={() =>
                      navigate(`/survey/${row.resourceId}/data?gradeStatus=pending&classId=${classId}`)
                    }
                  >
                    批改
                  </LinkAction>
                ) : null}
                {kind === 'repo' && (
                  <LinkAction onClick={() => setRepoAnswersRow(row)}>练习记录</LinkAction>
                )}
                {kind === 'project' && (
                  <LinkAction onClick={() => void openClassLink(row)}>班级链接</LinkAction>
                )}
                <LinkAction onClick={() => setEditing(row)}>编辑</LinkAction>
                <Popconfirm
                  title={'移除「' + (row.resourceName || (kind === 'repo' ? '该题库' : '该考试/问卷')) + '」？'}
                  description={
                    kind === 'repo'
                      ? '只解除本班的分配，不会删除题库本身。'
                      : '只解除本班的分配，不会删除考试/问卷本身。'
                  }
                  okText="移除"
                  okButtonProps={{ danger: true }}
                  cancelText="取消"
                  onConfirm={() => remove(row)}
                >
                  <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="bp-title" style={{ fontSize: 13 }}>
          考试与问卷 / 题库 / 资料
        </span>
        <Segmented
          size="small"
          value={kind}
          onChange={(value) => setKind(value as ResourceKind)}
          options={[
            { label: '考试/问卷', value: 'project' },
            { label: '题库', value: 'repo' },
            { label: '资料', value: 'file' },
          ]}
        />
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
          {kind === 'file'
            ? '给本班发布资料文件；取消资料不会删除文件本身'
            : kind === 'repo'
              ? '给本班分配题库并设置开放窗口；题库暂无全局窗口'
              : '给本班分配考试/问卷并设置开放窗口；全局窗口是硬上限'}
        </span>
        <div style={{ flex: 1 }} />
        {manageable && kind !== 'file' && (
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setAssignOpen(true)}>
            {kind === 'repo' ? '添加题库' : '添加考试/问卷'}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert type="warning" showIcon style={{ marginBottom: 10 }} title={loadError} />
      )}

      {!isMobile && manageable && kind !== 'file' && selectedResourceIds.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selectedResourceIds.length} 项</span>
          <Button size="small" type="primary" onClick={openBatch}>批量设置</Button>
          <Popconfirm
            title={'移除选中的 ' + selectedResourceIds.length + ' 项？'}
            description={kind === 'repo' ? '只解除本班分配，不会删除题库本身。' : '只解除本班分配，不会删除考试/问卷本身。'}
            okText="移除"
            okButtonProps={{ danger: true }}
            cancelText="取消"
            onConfirm={() => void removeBatch()}
          >
            <Button size="small" danger>批量移除</Button>
          </Popconfirm>
        </div>
      )}

      {kind === 'file' ? (
        <ClassFilesPanel classId={classId} manageable={manageable} />
      ) : forbidden ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              没有权限查看本班已分配的考试与题库
            </span>
          }
        />
      ) : isMobile ? (

        rows.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={kind === 'repo' ? '还没有给这个班分配题库' : '还没有给这个班分配考试/问卷'}
          />
        ) : (
          <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((row) => (
              <div key={row.id} className="bp-card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {manageable && (
                    <Checkbox
                      checked={selectedResourceIds.includes(row.id)}
                      aria-label="选择这项资源"
                      onChange={(e) =>
                        setSelectedResourceIds((prev) =>
                          e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                        )
                      }
                    />
                  )}
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {row.resourceName || '(未命名)'}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: '1px 6px',
                      border: '1px solid var(--bp-line)',
                      color: row.resourceMode === 'survey' ? 'var(--xuri-color-accent)' : 'var(--bp-orange)',
                      flex: '0 0 auto',
                    }}
                  >
                    {row.resourceMode === 'survey' ? '问卷' : kind === 'repo' ? '题库' : '考试'}
                  </span>
                </div>
                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {row.effectiveStatus === 'OPEN'
                    ? '进行中'
                    : row.effectiveStatus === 'NOT_STARTED'
                      ? '未开始'
                      : row.effectiveStatus === 'ENDED'
                        ? '已结束'
                        : '已关闭'}
                  {' · '}
                  {row.answerCount ?? 0} {kind === 'repo' ? '次练习' : '份答卷'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
                  {kind === 'project' && manageable && (
                    <Button
                      size="small"
                      onClick={() =>
                        navigate(`/survey/${row.resourceId}/data?gradeStatus=pending&classId=${classId}`)
                      }
                    >
                      批改
                    </Button>
                  )}
                  {kind === 'project' && manageable && (
                    <Button
                      size="small"
                      onClick={() =>
                        navigate(
                          '/survey/' +
                            row.resourceId +
                            '/report?classId=' +
                            encodeURIComponent(row.classId || classId) +
                            '&className=' +
                            encodeURIComponent(row.className || ''),
                        )
                      }
                    >
                      数据分析
                    </Button>
                  )}
                  {kind === 'project' && manageable && (
                    <Button size="small" onClick={() => setAnswersRow(row)}>
                      查看答卷
                    </Button>
                  )}
                  {kind === 'repo' && (
                    <Button size="small" onClick={() => setRepoAnswersRow(row)}>
                      练习记录
                    </Button>
                  )}
                  {kind === 'project' && manageable && (
                    <Button size="small" onClick={() => void openClassLink(row)}>
                      班级链接
                    </Button>
                  )}
                  {manageable && (
                    <Button size="small" onClick={() => setEditing(row)}>
                      编辑
                    </Button>
                  )}
                  {manageable && (
                    <Popconfirm
                      title={'移除「' + (row.resourceName || (kind === 'repo' ? '该题库' : '该考试/问卷')) + '」？'}
                      description={
                        kind === 'repo'
                          ? '只解除本班的分配，不会删除题库本身。'
                          : '只解除本班的分配，不会删除考试/问卷本身。'
                      }
                      okText="移除"
                      okButtonProps={{ danger: true }}
                      cancelText="取消"
                      onConfirm={() => remove(row)}
                    >
                      <Button size="small" danger>
                        删除
                      </Button>
                    </Popconfirm>
                  )}
                </div>
              </div>
            ))}
          </div>
          {manageable && (
            <MobileBatchBar
              allIds={rows.map((row) => row.id)}
              selected={selectedResourceIds}
              onChange={setSelectedResourceIds}
              unit="项"
              actions={
                <>
                  <Button size="small" type="primary" onClick={openBatch}>
                    批量设置
                  </Button>
                  <Popconfirm
                    title={'移除选中的 ' + selectedResourceIds.length + ' 项？'}
                    description={
                      kind === 'repo'
                        ? '只解除本班分配，不会删除题库本身。'
                        : '只解除本班分配，不会删除考试/问卷本身。'
                    }
                    okText="移除"
                    okButtonProps={{ danger: true }}
                    cancelText="取消"
                    onConfirm={() => void removeBatch()}
                  >
                    <Button size="small" danger>
                      批量移除
                    </Button>
                  </Popconfirm>
                </>
              }
            />
          )}
          </>
        )
      ) : (
      <TableScrollRegion label="班级考试/问卷与题库（可横向滚动）">
        <Table<ClassResource>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}


          scroll={isMobile ? { x: 1180 } : undefined}
          rowSelection={
            manageable
              ? {
                  selectedRowKeys: selectedResourceIds,
                  onChange: (keys) => setSelectedResourceIds(keys as string[]),
                }
              : undefined
          }
          pagination={{ pageSize: 8, hideOnSinglePage: true, size: 'small' }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  kind === 'repo' ? '还没有给这个班分配题库' : '还没有给这个班分配考试/问卷'
                }
              />
            ),
          }}
        />
      </TableScrollRegion>
      )}

      <Modal
        title="班级专属考试链接"
        open={linkOpen}
        onCancel={() => setLinkOpen(false)}
        footer={<Button onClick={() => setLinkOpen(false)}>关闭</Button>}
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="这个链接提交的匿名答卷会归到本班；普通公开链接没有班级归属，只在项目总面板的「普通链接匿名」里计数"
        />
        {linkLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>生成中…</div>
        ) : classLink ? (
          <Space orientation="vertical" style={{ width: '100%' }} size={12}>
            <Input.TextArea value={classLink} readOnly autoSize={{ minRows: 2, maxRows: 4 }} />
            <Space wrap>
              <Button
                onClick={async () => {
                  const ok = await copyText(classLink);
                  if (ok) {
                    message.success('已复制班级专属链接');
                  } else {
                    message.error('复制失败，请手动选中文本复制');
                  }
                }}
              >
                复制链接
              </Button>
              <Button
                disabled={!linkQr}
                onClick={() => {
                  if (!linkQr) return;
                  const a = document.createElement('a');
                  a.href = linkQr;
                  a.download = '班级考试链接-' + (linkRow?.resourceName || linkRow?.resourceId || '二维码') + '.png';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}
              >
                下载二维码
              </Button>
              <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                仅当该考试仍分配给本班且窗口开放时有效
              </span>
            </Space>
            <div style={{ display: 'flex', justifyContent: 'center', padding: 8, background: '#fff' }}>
              {linkQr ? (
                <img src={linkQr} alt="班级专属链接二维码" style={{ width: 180, height: 180, display: 'block' }} />
              ) : (
                <Spin />
              )}
            </div>
          </Space>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="链接生成失败，请重试" />
        )}
      </Modal>

      <ProjectBriefDrawer
        open={!!briefRow}
        projectId={briefRow?.resourceId || ''}
        onClose={() => setBriefRow(undefined)}
      />

      <ClassAnswersDrawer
        open={!!answersRow}
        projectId={answersRow?.resourceId || ''}
        deptId={answersRow?.classId || classId}
        deptName={answersRow?.className}
        projectName={answersRow?.resourceName}
        onClose={() => setAnswersRow(undefined)}
      />

      <ClassAnswersDrawer
        open={!!repoAnswersRow}
        projectId="exercise"
        deptId={repoAnswersRow?.classId || classId}
        deptName={repoAnswersRow?.className}
        projectName={repoAnswersRow?.resourceName}
        onClose={() => setRepoAnswersRow(undefined)}
      />

      <Modal
        title={'批量设置 · 已选 ' + selectedResourceIds.length + ' 项'}
        open={batchOpen}
        onCancel={() => setBatchOpen(false)}
        onOk={() => void submitBatch()}
        confirmLoading={batchSaving}
        okText="应用到选中项"
        cancelText="取消"
        width="min(720px, 96vw)"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.8, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span>未修改项保持「继承全局」；此处配置仅对本班生效，绝不影响试卷全局设置。</span>
          {kind !== 'repo' && (
            <Button size="small" onClick={() => batchForm.setFieldsValue(defaultOverrideFormFields(null, null))}>
              全部重置为继承全局
            </Button>
          )}
        </div>
        <Form form={batchForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          {kind === 'repo' ? (
            <>
              <Form.Item name="window" label="本班开放窗口">
                <DatePicker.RangePicker
                  showTime={{ format: 'HH:mm' }}
                  format="YYYY-MM-DD HH:mm"
                  allowEmpty={[true, true]}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item name="status" label="状态" valuePropName="checked">
                <Switch checkedChildren="开放" unCheckedChildren="关闭" />
              </Form.Item>
              <Form.Item name="practiceEnabled" label="允许本班练习" valuePropName="checked">
                <Switch checkedChildren="允许" unCheckedChildren="禁止" />
              </Form.Item>
            </>
          ) : (
            renderExamOverrideTabs()
          )}
        </Form>
      </Modal>

      <Modal
        title={kind === 'repo' ? '添加题库' : '添加考试 / 问卷'}
        open={assignOpen}
        onCancel={() => setAssignOpen(false)}
        onOk={() => void submitAssign()}
        confirmLoading={assignSaving}
        okText="分配"
        cancelText="取消"
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <Form form={assignForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          <Form.Item
            name="resourceIds"
            label={kind === 'repo' ? '题库' : '考试 / 问卷'}
            rules={[
              {
                required: true,
                message: kind === 'repo' ? '请选择要分配的题库' : '请选择要分配的考试或问卷',
              },
            ]}
          >
            <Select
              mode="multiple"
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder="搜索并选择，可多选（或点击下方按钮分类筛选）"
              loading={optionLoading}
              options={resourceOptions}
              notFoundContent={
                optionLoading
                  ? '加载中…'
                  : kind === 'repo'
                    ? '没有可分配的题库'
                    : '没有可分配的考试/问卷'
              }
            />
          </Form.Item>
          <div style={{ marginTop: -12, marginBottom: 12 }}>
            <Button size="small" onClick={() => setPickerOpen(true)}>
              {kind === 'repo' ? '从题库目录分类筛选选择' : '从考试/问卷目录分类筛选选择'}
            </Button>
          </div>

          <Form.Item
            name="window"
            label="本班开放窗口"
            extra={
              kind === 'repo'
                ? '题库暂无全局窗口，本班窗口留空=不限'
                : '全局窗口是硬上限，本班窗口必须落在其内；留空=继承全局'
            }
          >
            <DatePicker.RangePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
            />
          </Form.Item>

          <Form.Item
            name="status"
            label="状态"
            valuePropName="checked"
            extra={kind === 'repo' ? '关闭后本班学员看不到这些题库' : '关闭后本班学员看不到这些考试/问卷'}
          >
            <Switch checkedChildren="开放" unCheckedChildren="关闭" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={(kind === 'repo' ? '编辑题库开放设置' : '本班独有试卷配置') + (editing?.resourceName ? '：' + editing.resourceName : '')}
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submitEdit()}
        confirmLoading={editSaving}
        okText="保存本班配置"
        cancelText="取消"
        width="min(720px, 96vw)"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.8, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span>
            {kind === 'repo'
              ? '题库暂无全局窗口，本班窗口留空=不限。'
              : '所有选项默认「继承全局」，修改后仅对本班学员生效，不改动原试卷全局设置。'}
          </span>
          {kind !== 'repo' && (
            <Button size="small" onClick={() => editForm.setFieldsValue(defaultOverrideFormFields(null, null))}>
              全部重置为继承全局
            </Button>
          )}
        </div>
        <Form form={editForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          {kind === 'repo' ? (
            <>
              <Form.Item name="window" label="本班开放窗口">
                <DatePicker.RangePicker
                  showTime={{ format: 'HH:mm' }}
                  format="YYYY-MM-DD HH:mm"
                  allowEmpty={[true, true]}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item name="status" label="状态" valuePropName="checked">
                <Switch checkedChildren="开放" unCheckedChildren="关闭" />
              </Form.Item>
              <Form.Item
                name="practiceEnabled"
                label="允许本班练习"
                valuePropName="checked"
                extra="关闭后本班学员能看题库列表，但打开/练习会被拒绝"
              >
                <Switch checkedChildren="允许" unCheckedChildren="禁止" />
              </Form.Item>
            </>
          ) : (
            renderExamOverrideTabs()
          )}
        </Form>
      </Modal>
      <ResourcePickerModal
        open={pickerOpen}
        kind={kind === 'repo' ? 'repo' : 'exam'}
        multiple
        selectedIds={(assignForm.getFieldValue('resourceIds') as string[]) || []}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(ids) => {
          const prev = (assignForm.getFieldValue('resourceIds') as string[]) || [];
          assignForm.setFieldValue('resourceIds', Array.from(new Set([...prev, ...ids])));
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
