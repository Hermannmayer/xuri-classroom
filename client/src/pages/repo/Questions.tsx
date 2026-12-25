import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsMobile } from '../../hooks/useIsMobile';
import { Alert, Button, Checkbox, Dropdown, Empty, Form, Input, InputNumber, Modal, Pagination, Popconfirm, Select, Space, Spin, Table, Tag } from 'antd';
import {
  ArrowLeftOutlined,
  DeleteOutlined,
  DownOutlined,
  DownloadOutlined,
  FontSizeOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import LinkAction from '../../components/LinkAction';
import MobileBatchBar from '../../components/MobileBatchBar';
import TableScrollRegion from '../../components/TableScrollRegion';
import { download, get, getWithPagination, post } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import type { QuestionType, SurveySchema } from '../../schema/types';
import { pager, TABLE_COMPONENTS } from '../../components/DataTable';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import RepoExportModal, { type RepoExportTarget } from './RepoExportModal';
import AiRepoAuditDrawer from './ai/AiRepoAuditDrawer';
import ImportWizard from '../../features/import/ImportWizard';
import { importRepoQuestions } from '../../api/import';
import { ImportHelp } from '../../features/import/ImportHelp';
import RichTextEditor from '../../components/RichTextEditor';
import RichTextContent from '../../components/RichTextContent';
import { optionPlainText } from '../../renderer/questions/answers';










const HTML_TAG = /<[a-zA-Z][^>]*>/;

function hasHtmlMarkup(text?: string): boolean {
  return !!text && HTML_TAG.test(text);
}




interface TemplateView {
  id: string;
  name?: string;
  questionType?: string;
  template?: SurveySchema;
  tag?: string[];
  category?: string;
  mode?: string;
  repoId?: string;
  previewUrl?: string;
  createAt?: string;
  chapter?: string;
  difficulty?: string;
}

const TYPE_LABEL: Record<string, string> = {
  Radio: '单选',
  Checkbox: '多选',
  Judge: '判断',
  FillBlank: '填空',
  Textarea: '简答',
  Select: '下拉',
  Score: '评分',
  MultipleBlank: '多空',
  MatrixRadio: '矩阵单选',
  MatrixCheckbox: '矩阵多选',
  MatrixFillBlank: '矩阵填空',
  Nps: 'NPS',
  Upload: '上传',
  RichText: '富文本',
};

const TYPE_COLOR: Record<string, string> = {
  Radio: 'blue',
  Checkbox: 'cyan',
  Judge: 'orange',
  FillBlank: 'purple',
  Textarea: 'green',
};

interface OptionDraft {
  id: string;
  text: string;
}

const CHOICE_TYPES = new Set(['Radio', 'Checkbox', 'Judge']);

let optionSeq = 0;
function newOptionId() {
  optionSeq += 1;
  return `opt_${Date.now().toString(36)}_${optionSeq.toString(36)}`;
}

/** 从模板 children/dataSource 提取选项，保留原 option id */
function templateOptions(template?: SurveySchema): OptionDraft[] {
  const fromChildren = (template?.children ?? [])
    .filter((child) => child.type === 'Option' || !child.type)
    .map((child) => ({ id: child.id, text: child.title ?? '' }));
  if (fromChildren.length) return fromChildren;
  return (template?.dataSource ?? []).map((item) => ({ id: item.value, text: item.label ?? '' }));
}

/** 正确答案：选择题存 option.attribute.examCorrectAnswer，填空/简答存第一个空位 */
function templateCorrect(template: SurveySchema | undefined, type: string, options: OptionDraft[]): string | string[] {
  if (type === 'Checkbox') {
    return options
      .filter((opt) => Boolean(template?.children?.find((child) => child.id === opt.id)?.attribute?.examCorrectAnswer))
      .map((opt) => opt.id);
  }
  if (CHOICE_TYPES.has(type)) {
    return (
      options.find((opt) => Boolean(template?.children?.find((child) => child.id === opt.id)?.attribute?.examCorrectAnswer))
        ?.id ?? ''
    );
  }
  return template?.children?.[0]?.attribute?.examCorrectAnswer ?? template?.attribute?.examCorrectAnswer ?? '';
}

export default function RepoQuestions() {
  const { repoId = '', mode = 'normal' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();



  const stateRepoName = (location.state as { repoName?: string } | null)?.repoName;
  const queryRepoName = new URLSearchParams(location.search).get('repoName') || undefined;
  const [repoDetail, setRepoDetail] = useState<{ id?: string; name?: string }>({});
  const repoName = stateRepoName || queryRepoName || (repoDetail.id === repoId ? repoDetail.name : undefined);

  useEffect(() => {
    if (!repoId || stateRepoName || queryRepoName) return;
    let alive = true;
    get<{ name?: string }>('/api/repo/detail', { id: repoId })
      .then((repo) => {
        if (alive && repo?.name) setRepoDetail({ id: repoId, name: repo.name });
      })
      // 没有 repo:detail 时静默降级成「题库题目」，不打扰只读浏览的人
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [repoId, stateRepoName, queryRepoName]);

  const isMobile = useIsMobile();
  const [rows, setRows] = useState<TemplateView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [keyword, setKeyword] = useState('');
  const [questionType, setQuestionType] = useState<string>();
  const [tagFilter, setTagFilter] = useState<string[]>([]);

  const [typeOptions, setTypeOptions] = useState<string[]>([]);
  const [tagOptions, setTagOptions] = useState<string[]>([]);
  const [tagFilterOptions, setTagFilterOptions] = useState<string[]>([]);
  const [tagFilterLoading, setTagFilterLoading] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchTags, setBatchTags] = useState<string[]>([]);
  const [batchAppendTag, setBatchAppendTag] = useState(true);
  const [batchDifficulty, setBatchDifficulty] = useState<string | undefined>(undefined);
  const [batchScore, setBatchScore] = useState<number | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  const [loadError, setLoadError] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [authorities, setAuthorities] = useState<string[]>([]);

  const [exportTarget, setExportTarget] = useState<RepoExportTarget | null>(null);

  useEffect(() => {
    void loadAuthorities().then((a) => setAuthorities(a));
  }, []);


  const canImport = can(authorities, PERMISSION_CODES.templateImport);
  const canExport = can(authorities, PERMISSION_CODES.repoExport);
  const canEdit = can(authorities, PERMISSION_CODES.templateUpdate);
  const canDelete = can(authorities, PERMISSION_CODES.templateDelete);



  const canUseAi = can(authorities, PERMISSION_CODES.aiUse);
  const canApplyAiAudit =
    can(authorities, PERMISSION_CODES.templateUpdate) || can(authorities, PERMISSION_CODES.repoUpdate);
  const [auditOpen, setAuditOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const aiParam = searchParams.get('ai');



  useEffect(() => {
    if (aiParam === 'audit' && canUseAi) setAuditOpen(true);
  }, [aiParam, canUseAi]);


  const closeAudit = useCallback(() => {
    setAuditOpen(false);
    if (!aiParam) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('ai');
        return next;
      },
      { replace: true },
    );
  }, [aiParam, setSearchParams]);

  const [editing, setEditing] = useState<TemplateView | null>(null);
  const [saving, setSaving] = useState(false);
  const [editDescription, setEditDescription] = useState('');
  const [options, setOptions] = useState<OptionDraft[]>([]);
  const [editingOption, setEditingOption] = useState<OptionDraft>();
  const [optionDraft, setOptionDraft] = useState('');
  const [correct, setCorrect] = useState<string | string[]>('');

  const [blanks, setBlanks] = useState<string[]>([]);
  const [editForm] = Form.useForm<{
    title: string;
    score?: number;
    analysis?: string;
    tags?: string[];
    chapter?: string;
    difficulty?: string;
  }>();

  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!repoId) return;
    const ticket = ++requestSeq.current;
    setLoading(true);
    setLoadError(undefined);
    try {
      const res = await getWithPagination<TemplateView>('/api/template/list', {
        repoId,
        current: page,
        pageSize,
        name: keyword,
        questionType: questionType || undefined,
        tag: tagFilter.length ? tagFilter : undefined,
      });
      if (ticket !== requestSeq.current) return;
      setRows(res.data);
      setTotal(res.total);
      // 下拉选项从当前/已加载数据里累积，避免筛选后选项消失
      const nextTypes = res.data.map((row) => row.questionType).filter((t): t is string => Boolean(t));
      const nextTags = res.data.flatMap((row) => row.tag ?? row.template?.tags ?? []);
      setTypeOptions((prev) => Array.from(new Set([...prev, ...nextTypes])));
      setTagOptions((prev) => Array.from(new Set([...prev, ...nextTags])));
    } catch (e) {
      if (ticket !== requestSeq.current) return;

      const err = e as Error & { code?: number };
      const base =
        err.code === 403
          ? '当前账号无法查看该题库题目（请确认题库已授权给您或所属班级）'
          : err.message || '读取题目列表失败';
      setLoadError(err.code ? `${base}（错误码 ${err.code}）` : base);
      message.error(base);
    } finally {
      if (ticket === requestSeq.current) setLoading(false);
    }
  }, [repoId, page, pageSize, keyword, questionType, tagFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setTypeOptions([]);
    if (!repoId) return;
    let alive = true;
    void getWithPagination<{ id: string; repoQuestionTypes?: { questionType: string; total: number }[] }>(
      '/api/repo/list',
      { current: 1, pageSize: 200 },
    )
      .then((res) => {
        if (!alive) return;
        const hit = (res.data ?? []).find((item) => item.id === repoId);
        const existing = (hit?.repoQuestionTypes ?? [])
          .filter((item) => Number(item.total ?? 0) > 0 && item.questionType)
          .map((item) => item.questionType);
        if (existing.length > 0) {
          setTypeOptions((prev) => Array.from(new Set([...existing, ...prev])));
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [repoId]);

  useEffect(() => {
    setTagFilter((prev) => (prev.length ? [] : prev));
    setTagFilterOptions((prev) => (prev.length ? [] : prev));
    if (!repoId) return;
    let alive = true;
    setTagFilterLoading(true);
    get<string[]>('/api/template/listTag', { repoId })
      .then((list) => {
        if (!alive) return;
        const tags = Array.isArray(list)
          ? Array.from(new Set(list.map((tag) => (typeof tag === 'string' ? tag.trim() : '')).filter(Boolean)))
          : [];
        setTagFilterOptions(tags);
        setTagOptions((prev) => Array.from(new Set([...prev, ...tags])));
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setTagFilterLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [repoId]);

  useEffect(() => {
    setSelectedKeys([]);
  }, [repoId, page, pageSize, keyword, questionType, tagFilter]);

  const hasFilter = Boolean(keyword || questionType || tagFilter.length);

  const editType = editing?.questionType ?? editing?.template?.type ?? '';
  const isChoice = CHOICE_TYPES.has(editType);
  const isJudge = editType === 'Judge';
  const isMulti = editType === 'Checkbox';
  const isMultipleBlank = editType === 'MultipleBlank';

  const editChildren = editing?.template?.children ?? [];


  useEffect(() => {
    if (!editing) return;
    const template = editing.template;
    const type = editing.questionType ?? template?.type ?? '';
    let opts = templateOptions(template);
    if (CHOICE_TYPES.has(type)) {
      if (type === 'Judge') {
        opts = opts.slice(0, 2);
        while (opts.length < 2) {
          opts.push({ id: newOptionId(), text: opts.length === 0 ? '正确' : '错误' });
        }
        opts = opts.map((opt, index) => ({ ...opt, text: opt.text || (index === 0 ? '正确' : '错误') }));
      } else if (opts.length === 0) {
        opts = [
          { id: newOptionId(), text: '' },
          { id: newOptionId(), text: '' },
        ];
      } else {
        opts = opts.slice(0, 8);
      }
    }
    setOptions(opts);
    setCorrect(templateCorrect(template, type, opts));

    setBlanks(
      type === 'MultipleBlank'
        ? (template?.children ?? []).length
          ? (template?.children ?? []).map((child) => child.attribute?.examCorrectAnswer ?? '')
          : ['']
        : [],
    );
    setEditDescription(template?.description || '');
    editForm.setFieldsValue({
      title: template?.title || editing.name || '',
      score: template?.attribute?.examScore,
      analysis: template?.attribute?.examAnalysis,
      tags: editing.tag ?? template?.tags ?? [],
      chapter: template?.chapter,
      difficulty: template?.difficulty,
    });
  }, [editing, editForm]);

  const doImport = async (file: File) => {
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('repoId', repoId);
      fd.append('file', file);
      await post<void>('/api/repo/import', fd);
      message.success('导入成功');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  /** 导出题目：先挡掉空题库/加载失败，再打开共用导出弹窗 */
  const openExport = () => {
    if (!loading && total === 0 && !hasFilter) {
      message.warning(loadError ? '题目列表没有加载成功，先点「重新加载」' : '题库还没有题目，先导入再操作');
      return;
    }
    setExportTarget({ id: repoId, name: repoName, total });
  };

  const batchDelete = async () => {
    if (!selectedKeys.length) return;
    const count = selectedKeys.length;
    setDeleting(true);
    try {

      await post<void>('/api/template/delete', { ids: selectedKeys });
      message.success(`已删除 ${count} 道题`);
      setSelectedKeys([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const batchUnbind = async () => {
    if (!selectedKeys.length || !repoId) return;
    const count = selectedKeys.length;
    setDeleting(true);
    try {
      await post<void>('/api/repo/unbind', { repoId, ids: selectedKeys });
      message.success(`已将 ${count} 道题移出本题库`);
      setSelectedKeys([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const openBatchEdit = () => {
    setBatchTags([]);
    setBatchAppendTag(true);
    setBatchDifficulty(undefined);
    setBatchScore(null);
    setBatchOpen(true);
  };

  const applyBatchEdit = async () => {
    if (!selectedKeys.length) return;
    const tagChanged = batchTags.length > 0 || !batchAppendTag;
    if (!tagChanged && batchDifficulty === undefined && batchScore === null) {
      message.warning('至少设置一项：标签、难度或分值');
      return;
    }
    setBatchSaving(true);
    try {
      await post<void>('/api/template/batchUpdate', {
        ids: selectedKeys,
        tag: tagChanged ? batchTags : undefined,
        appendTag: batchAppendTag,
        difficulty: batchDifficulty === '__clear__' ? '' : batchDifficulty,
        score: batchScore ?? undefined,
      });
      message.success('已更新 ' + selectedKeys.length + ' 道题');
      setBatchOpen(false);
      setSelectedKeys([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBatchSaving(false);
    }
  };

  const removeOne = async (row: TemplateView) => {
    try {
      await post<void>('/api/template/delete', { ids: [row.id] });
      message.success('已删除');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const changeOption = (id: string, text: string) => {
    setOptions((prev) => prev.map((opt) => (opt.id === id ? { ...opt, text } : opt)));
  };

  const addOption = () => {
    setOptions((prev) => (prev.length >= 8 ? prev : [...prev, { id: newOptionId(), text: '' }]));
  };

  const removeOption = (id: string) => {
    if (options.length <= 1) return;
    setOptions((prev) => prev.filter((opt) => opt.id !== id));
    setCorrect((prev) =>
      Array.isArray(prev) ? prev.filter((item) => item !== id) : prev === id ? '' : prev,
    );
  };

  const saveEdit = async () => {
    if (!editing) return;
    const values = await editForm.validateFields();
    setSaving(true);
    try {
      const base = editing.template;
      const type = (editing.questionType ?? base?.type ?? 'FillBlank') as QuestionType;
      const judge = type === 'Judge';
      const multi = type === 'Checkbox';
      const correctIds = multi
        ? Array.isArray(correct)
          ? correct
          : []
        : typeof correct === 'string' && correct
          ? [correct]
          : [];
      const oldChildren = base?.children ?? [];
      let children: SurveySchema[] = oldChildren;
      let dataSource = base?.dataSource;

      if (CHOICE_TYPES.has(type)) {
        children = options.map((opt, index): SurveySchema => {
          const previous = oldChildren.find((child) => child.id === opt.id);
          const text = judge ? opt.text || (index === 0 ? '正确' : '错误') : opt.text;
          const attribute = { ...(previous?.attribute ?? {}) };
          if (hasHtmlMarkup(text)) attribute.richTitle = true;
          else delete attribute.richTitle;
          attribute.examCorrectAnswer = correctIds.includes(opt.id) ? opt.id : undefined;
          return {
            id: opt.id,
            title: text,
            type: 'Option',
            attribute,
          };
        });
        dataSource = options.map((opt, index) => ({
          label: judge ? opt.text || (index === 0 ? '正确' : '错误') : opt.text,
          value: opt.id,
        }));
      } else if (type === 'MultipleBlank') {
        // 多空填空：逐空写回对应 child 的 examCorrectAnswer；空值置 undefined，避免残留旧答案
        const answers = blanks.map((value) => value.trim());
        if (children.length) {
          children = children.map((child, index) => ({
            ...child,
            attribute: { ...(child.attribute ?? {}), examCorrectAnswer: answers[index] || undefined },
          }));
        } else {
          children = answers.map((answer) => ({
            id: newOptionId(),
            title: '',
            type: 'Option',
            attribute: { examCorrectAnswer: answer || undefined },
          }));
        }
      } else {

        const correctText = typeof correct === 'string' ? correct.trim() : '';
        if (children.length) {
          children = children.map((child, index) =>
            index === 0
              ? {
                  ...child,
                  attribute: { ...(child.attribute ?? {}), examCorrectAnswer: correctText || undefined },
                }
              : child,
          );
        } else {
          children = [
            {
              id: newOptionId(),
              title: '',
              type: 'Option',
              attribute: { examCorrectAnswer: correctText || undefined },
            },
          ];
        }
      }

      const nextTemplate: SurveySchema = {
        ...(base ?? { id: editing.id, title: values.title.trim(), type, attribute: {} }),
        title: values.title.trim(),
        type,
        description: editDescription || undefined,
        attribute: {
          ...(base?.attribute ?? {}),
          examScore: values.score,
          examAnalysis: values.analysis?.trim() || undefined,
        },
        tags: values.tags ?? [],
        chapter: values.chapter?.trim() || undefined,
        difficulty: values.difficulty || undefined,
        children,
        dataSource,
      };


      await post<void>('/api/template/update', {
        id: editing.id,
        name: values.title.trim(),
        questionType: type,
        template: nextTemplate,
        mode: editing.mode,
        tag: values.tags ?? [],
        chapter: values.chapter?.trim() || undefined,
        difficulty: values.difficulty || undefined,
        category: editing.category,
        repoId: editing.repoId ?? repoId,
        previewUrl: editing.previewUrl,
      });
      message.success('已保存');
      setEditing(null);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };


  if (!repoId) {
    return (
      <div className="bp-card" style={{ padding: 32 }}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <div style={{ lineHeight: 1.9 }}>
              没有取到题库 ID，链接可能不完整。
              <br />
              请回到题库列表重新进入这个题库。
            </div>
          }
        >
          <Button type="primary" onClick={() => navigate('/repo/index')}>
            返回题库列表
          </Button>
        </Empty>
      </div>
    );
  }

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 18,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          {!isMobile && (
            <Button
              type="text"
              icon={<ArrowLeftOutlined />}
              onClick={() => {
                const idx = (window.history.state as { idx?: number } | null)?.idx;
                if (typeof idx === 'number' && idx > 0) navigate(-1);
                else navigate('/repo/index', { replace: true });
              }}
            />
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
              QUESTIONS / 题目管理 · {mode.toUpperCase()}
            </div>
            <h2
              className="bp-title"
              style={{
                fontSize: 18,
                margin: '6px 0 0',
                letterSpacing: '0.06em',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {repoName || '题库题目'}
            </h2>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              {loadError
                ? '题目列表没有加载成功，详见下方说明'
                : `共 ${total} 道题${
                    canImport ? ' · 支持 Excel / 文本导入，导出按题型分 sheet' : ' · 只读浏览'
                  }`}
            </div>
          </div>
        </div>
        <Space wrap>
          {canUseAi && (
            <Button icon={<SafetyCertificateOutlined />} onClick={() => setAuditOpen(true)}>
              AI 体检
            </Button>
          )}
          {canImport && (
            <>
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    { key: 'excel', label: '导入 Excel（按题型分表）' },
                    { key: 'text', label: '导入文本（粘贴题目）' },
                    { key: 'word', label: '导入 Word（按模板）' },
                  ],
                  onClick: ({ key }) => {
                    if (key === 'excel') fileInputRef.current?.click();
                    else if (key === 'text' || key === 'word') setImportOpen(true);
                  },
                }}
              >
                <Button icon={<UploadOutlined />} loading={importing}>
                  导入 <DownOutlined />
                </Button>
              </Dropdown>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void doImport(file);
                  e.target.value = '';
                }}
              />
            </>
          )}
          {canImport && (
            <Button
              icon={<DownloadOutlined />}
              onClick={() =>
                void download('/api/file/downloadTemplate', { name: '题库导入模板' }, '题库导入模板.xlsx').catch(
                  (e) => message.error((e as Error).message),
                )
              }
            >
              下载模板
            </Button>
          )}
          {canExport && (
            <Button icon={<DownloadOutlined />} onClick={openExport}>
              导出
            </Button>
          )}
        </Space>
      </div>


      {canImport && <ImportHelp formats={['excel']} />}

      <hr className="bp-dim" style={{ margin: '0 0 16px' }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <Select
          allowClear
          value={questionType}
          placeholder="全部题型"
          style={{ width: isMobile ? '100%' : 140, flexShrink: 0 }}
          onChange={(v) => {
            setQuestionType(v);
            setPage(1);
          }}
          options={typeOptions.map((t) => ({ value: t, label: TYPE_LABEL[t] ?? t }))}
        />
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          value={tagFilter}
          placeholder="标签筛选"
          loading={tagFilterLoading}
          notFoundContent={tagFilterLoading ? '加载中…' : '暂无标签'}
          style={{ width: isMobile ? '100%' : 220, flexShrink: 0 }}
          onChange={(value) => {
            setTagFilter(value);
            setPage(1);
          }}
          options={tagFilterOptions.map((tag) => ({ value: tag, label: tag }))}
        />
        <Input.Search
          allowClear
          placeholder="搜索题干"
          style={{ width: isMobile ? '100%' : 220, flexShrink: 0 }}
          onSearch={(v) => {
            setKeyword(v.trim());
            setPage(1);
          }}
        />
      </div>

      {!isMobile && (canEdit || canDelete) && selectedKeys.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 10,
            padding: '8px 10px',
            border: '1px dashed var(--bp-line)',
          }}
        >
          <span style={{ fontSize: 12 }}>已选中 {selectedKeys.length} 道</span>
          <div style={{ flex: 1 }} />
          {canEdit && (
            <Button size="small" onClick={openBatchEdit}>
              批量设置标签 / 难度 / 分值
            </Button>
          )}
          {canEdit && (
            <Popconfirm
              title={`将选中的 ${selectedKeys.length} 道题移出本题库？`}
              description="仅解除与当前题库的绑定，不会删除其他关联引用。"
              okText="移出"
              cancelText="取消"
              onConfirm={() => batchUnbind()}
            >
              <Button size="small" loading={deleting}>
                移出本题库
              </Button>
            </Popconfirm>
          )}
          {canDelete && (
            <Popconfirm
              title={`删除选中的 ${selectedKeys.length} 道题？`}
              description="删除后不可恢复。"
              okText="删除"
              cancelText="取消"
              onConfirm={() => batchDelete()}
            >
              <Button danger size="small" icon={<DeleteOutlined />} loading={deleting}>
                批量删除
              </Button>
            </Popconfirm>
          )}
          <Button size="small" onClick={() => setSelectedKeys([])}>
            取消选择
          </Button>
        </div>
      )}

      {loadError ? (
        <div className="bp-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Alert
            type="error"
            showIcon
            title="题目列表加载失败"
            description={
              <div style={{ lineHeight: 1.9 }}>
                {loadError}
                <br />
                可能是没有查看该题库的权限（需要 repo:detail / template:list），也可能是后端接口暂时不可用。
              </div>
            }
          />
          <Space wrap>
            <Button type="primary" onClick={() => void load()}>
              重新加载
            </Button>
            <Button onClick={() => navigate('/repo/index')}>返回题库</Button>
          </Space>
        </div>
      ) : isMobile ? (
        <Spin spinning={loading}>
          {rows.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rows.map((row, index) => {
                const tags = row.tag?.length ? row.tag : row.template?.tags;
                const score = row.template?.attribute?.examScore;
                return (
                  <div key={row.id} className="bp-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {canDelete && (
                        <Checkbox
                          checked={selectedKeys.includes(row.id)}
                          onChange={(e) =>
                            setSelectedKeys((prev) =>
                              e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                            )
                          }
                        />
                      )}
                      <span style={{ color: 'var(--bp-text-soft)', fontSize: 11, flex: '0 0 auto' }}>
                        {(page - 1) * pageSize + index + 1}
                      </span>
                      <Tag color={TYPE_COLOR[row.questionType ?? ''] ?? 'default'} style={{ flex: '0 0 auto' }}>
                        {TYPE_LABEL[row.questionType ?? ''] ?? row.questionType ?? '—'}
                      </Tag>
                      {row.difficulty || row.template?.difficulty ? (
                        <Tag style={{ flex: '0 0 auto' }}>{row.difficulty || row.template?.difficulty}</Tag>
                      ) : null}
                      <div style={{ flex: 1 }} />
                      {score != null && <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{score} 分</span>}
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                      {hasHtmlMarkup(row.template?.title) ? (
                        <RichTextContent className="rich-text-content" html={row.template?.title} />
                      ) : (
                        row.template?.title || row.name || '(无题干)'
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11, color: 'var(--bp-text-soft)' }}>
                      <span>{row.chapter || row.template?.chapter || '未分章节'}</span>
                      <span>{row.createAt || '—'}</span>
                    </div>
                    {(tags?.length || canEdit || canDelete) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {tags?.map((tag) => <Tag key={tag}>{tag}</Tag>)}
                        <div style={{ flex: 1 }} />
                        {canEdit && <Button size="small" onClick={() => setEditing(row)}>编辑</Button>}
                        {canDelete && (
                          <Popconfirm
                            title="删除这道题？"
                            description="删除后不可恢复。"
                            okText="删除"
                            cancelText="取消"
                            onConfirm={() => removeOne(row)}
                          >
                            <Button size="small" danger>删除</Button>
                          </Popconfirm>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={hasFilter ? '没有匹配的题目' : '题库还没有题目'} />
          )}
          {total > pageSize && (
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
              <Pagination current={page} pageSize={pageSize} total={total} onChange={setPage} />
            </div>
          )}
        </Spin>
      ) : (
      <TableScrollRegion label="题目列表（可横向滚动）">
      <Table<TemplateView>
        rowKey="id"
        size="middle"
        components={TABLE_COMPONENTS}
        loading={loading}
        dataSource={rows}
        scroll={{ x: 900 }}
        rowSelection={
          canDelete
            ? {
                selectedRowKeys: selectedKeys,
                onChange: (keys) => setSelectedKeys(keys.map(String)),
              }
            : undefined
        }
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                hasFilter
                  ? '没有匹配的题目'
                  : canImport
                    ? '题库还没有题目，点右上角「导入 Excel」批量添加'
                    : '题库还没有题目'
              }
            />
          ),
        }}
        pagination={pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 道题`)}
        columns={[
          {
            title: '序号',
            width: 70,
            render: (_: unknown, __, index) => (page - 1) * pageSize + index + 1,
          },
          {
            title: '题型',
            dataIndex: 'questionType',
            width: 110,
            render: (t) => <Tag color={TYPE_COLOR[t] ?? 'default'}>{TYPE_LABEL[t] ?? t ?? '—'}</Tag>,
          },
          {
            title: '章节',
            width: 150,
            render: (_: unknown, row) => row.chapter || row.template?.chapter || '—',
          },
          {
            title: '难度',
            width: 80,
            render: (_: unknown, row) => row.difficulty || row.template?.difficulty || '—',
          },
          {
            title: '题干',
            dataIndex: 'name',
            render: (_: unknown, row) =>
              hasHtmlMarkup(row.template?.title) ? (


                <RichTextContent className="rich-text-content" html={row.template?.title} />
              ) : (
                <span style={{ whiteSpace: 'pre-wrap' }}>{row.template?.title || row.name || '(无题干)'}</span>
              ),
          },
          {
            title: '分值',
            width: 90,
            render: (_: unknown, row) => {
              const score = row.template?.attribute?.examScore;
              return score == null ? '—' : `${score} 分`;
            },
          },
          {
            title: '标签',
            width: 180,
            render: (_: unknown, row) => {
              const tags = row.tag?.length ? row.tag : row.template?.tags;
              return tags?.length ? (
                <Space size={4} wrap>
                  {tags.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </Space>
              ) : (
                '—'
              );
            },
          },
          {
            title: '创建时间',
            dataIndex: 'createAt',
            width: 170,
            render: (v) => v || '—',
          },
          ...(canEdit || canDelete
            ? [
                {
                  title: '操作',
                  width: 140,
                  render: (_: unknown, row: TemplateView) => (
                    <Space size={10}>
                      {canEdit && <LinkAction onClick={() => setEditing(row)}>编辑</LinkAction>}
                      {canDelete && (
                        <Popconfirm
                          title="删除这道题？"
                          description="删除后不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => removeOne(row)}
                        >
                          <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                        </Popconfirm>
                      )}
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      </TableScrollRegion>
      )}

      {isMobile && (
        <MobileBatchBar
          allIds={rows.map((row) => row.id)}
          selected={selectedKeys}
          onChange={setSelectedKeys}
          unit="道题"
          actions={
            <>
              {canEdit && (
                <Button size="small" onClick={openBatchEdit}>
                  批量设置标签 / 难度 / 分值
                </Button>
              )}
              {canEdit && (
                <Popconfirm
                  title={`将选中的 ${selectedKeys.length} 道题移出本题库？`}
                  description="仅解除与当前题库的绑定，不会删除其他关联引用。"
                  okText="移出"
                  cancelText="取消"
                  onConfirm={() => batchUnbind()}
                >
                  <Button size="small" loading={deleting}>
                    移出本题库
                  </Button>
                </Popconfirm>
              )}
              {canDelete && (
                <Popconfirm
                  title={`删除选中的 ${selectedKeys.length} 道题？`}
                  description="删除后不可恢复。"
                  okText="删除"
                  cancelText="取消"
                  onConfirm={() => batchDelete()}
                >
                  <Button danger size="small" icon={<DeleteOutlined />} loading={deleting}>
                    批量删除
                  </Button>
                </Popconfirm>
              )}
            </>
          }
        />
      )}

      <Modal
        title={'批量设置（' + selectedKeys.length + ' 道题）'}
        open={batchOpen}
        onCancel={() => setBatchOpen(false)}
        onOk={() => void applyBatchEdit()}
        confirmLoading={batchSaving}
        okText="应用"
        cancelText="取消"
        destroyOnHidden
      >
        <Form layout="vertical" size="small">
          <Form.Item label="标签">
            <Select
              mode="tags"
              allowClear
              value={batchTags}
              placeholder="输入标签后回车，可多个"
              onChange={(value) => setBatchTags(value)}
              options={tagOptions.map((tag) => ({ value: tag, label: tag }))}
            />
          </Form.Item>
          <Form.Item>
            <Checkbox checked={batchAppendTag} onChange={(e) => setBatchAppendTag(e.target.checked)}>
              追加到原标签（不勾选则用上面的标签覆盖）
            </Checkbox>
          </Form.Item>
          <Form.Item label="难度">
            <Select
              allowClear
              value={batchDifficulty}
              placeholder="不修改"
              onChange={(value) => setBatchDifficulty(value)}
              options={[
                { value: '易', label: '易' },
                { value: '中', label: '中' },
                { value: '难', label: '难' },
                { value: '__clear__', label: '清空难度' },
              ]}
            />
          </Form.Item>
          <Form.Item label="每题分值">
            <InputNumber
              min={0}
              step={0.5}
              style={{ width: '100%' }}
              value={batchScore ?? undefined}
              placeholder="不修改"
              onChange={(value) => setBatchScore(value === null ? null : Number(value))}
            />
          </Form.Item>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
            不填的项保持原样；标签可以追加或覆盖。
          </div>
        </Form>
      </Modal>

      <Modal
        title="编辑题目"
        open={!!editing}
        width="min(720px, 94vw)"
        onCancel={() => setEditing(null)}
        onOk={saveEdit}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
        styles={{ body: { maxHeight: '70vh', overflowY: 'auto' } }}
      >
        <Form form={editForm} layout="vertical" size="small" preserve={false}>
          <Form.Item
            name="title"
            label="题干"
            rules={[{ required: true, whitespace: true, message: '请输入题干' }]}
          >
            <Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} placeholder="请输入题干" />
          </Form.Item>

          {isChoice && (
            <Form.Item label={isJudge ? '选项（正确/错误）' : '选项（最多 8 个）'}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {options.map((opt, index) => (
                  <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 18, color: 'var(--bp-text-soft)' }}>
                      {String.fromCharCode(65 + index)}
                    </span>
                    {hasHtmlMarkup(opt.text) ? (
                      <div className="option-rich-preview">
                        <RichTextContent html={opt.text} />
                      </div>
                    ) : (
                      <Input
                        value={opt.text}
                        placeholder={`选项 ${String.fromCharCode(65 + index)}`}
                        onChange={(e) => changeOption(opt.id, e.target.value)}
                      />
                    )}
                    <Button
                      type="text"
                      icon={<FontSizeOutlined />}
                      title="富文本 / 图片"
                      onClick={() => {
                        setEditingOption(opt);
                        setOptionDraft(opt.text);
                      }}
                    />
                    {!isJudge && (
                      <Button
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        disabled={options.length <= 1}
                        onClick={() => removeOption(opt.id)}
                      />
                    )}
                  </div>
                ))}
                {!isJudge && (
                  <Button icon={<PlusOutlined />} disabled={options.length >= 8} onClick={addOption}>
                    添加选项
                  </Button>
                )}
              </div>
            </Form.Item>
          )}

          <Form.Item label={isMultipleBlank ? '正确答案（逐空填写）' : '正确答案'}>
            {isChoice ? (
              isMulti ? (
                <Select
                  mode="multiple"
                  allowClear
                  value={Array.isArray(correct) ? correct : []}
                  placeholder="选择正确选项（可多选）"
                  onChange={(v) => setCorrect(v)}
                  options={options.map((opt, index) => ({
                    value: opt.id,
                    label: `${String.fromCharCode(65 + index)}. ${optionPlainText(opt.text)}`,
                  }))}
                />
              ) : (
                <Select
                  allowClear
                  value={typeof correct === 'string' && correct ? correct : undefined}
                  placeholder={isJudge ? '选择正确/错误' : '选择正确选项'}
                  onChange={(v) => setCorrect(v ?? '')}
                  options={options.map((opt, index) => ({
                    value: opt.id,
                    label: isJudge
                      ? optionPlainText(opt.text)
                      : `${String.fromCharCode(65 + index)}. ${optionPlainText(opt.text)}`,
                  }))}
                />
              )
            ) : isMultipleBlank ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {blanks.map((value, index) => (
                  <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 48, flexShrink: 0, fontSize: 11, color: 'var(--bp-text-soft)' }}>
                      空 {index + 1}
                    </span>
                    <Input
                      value={value}
                      placeholder={editChildren[index]?.title || `第 ${index + 1} 空的正确答案`}
                      onChange={(e) =>
                        setBlanks((prev) => prev.map((item, i) => (i === index ? e.target.value : item)))
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <Input.TextArea
                autoSize={{ minRows: 1, maxRows: 4 }}
                value={typeof correct === 'string' ? correct : ''}
                placeholder="填写正确答案"
                onChange={(e) => setCorrect(e.target.value)}
              />
            )}
          </Form.Item>

          <Form.Item label="描述">
            <RichTextEditor
              value={editDescription}
              onChange={setEditDescription}
              placeholder="输入题目描述，可插入图片"
              ownerType="repo"
              ownerId={editing?.repoId ?? repoId}
              questionId={editing?.id}
            />
          </Form.Item>

          <Form.Item name="score" label="分值">
            <InputNumber min={0} step={0.5} style={{ width: 160 }} placeholder="选填" />
          </Form.Item>
          <div style={{ display: 'flex', gap: 12 }}>
            <Form.Item name="chapter" label="章节" style={{ flex: 1 }}>
              <Input placeholder="例如：第一章 基础护理" />
            </Form.Item>
            <Form.Item name="difficulty" label="难度" style={{ width: 160 }}>
              <Select
                allowClear
                placeholder="选填"
                options={[
                  { value: '易', label: '易' },
                  { value: '中', label: '中' },
                  { value: '难', label: '难' },
                ]}
              />
            </Form.Item>
          </div>
          <Form.Item name="analysis" label="解析">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="选填" />
          </Form.Item>
          <Form.Item name="tags" label="标签">
            <Select
              mode="tags"
              allowClear
              placeholder="输入后回车添加标签"
              options={tagOptions.map((t) => ({ value: t, label: t }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(editingOption)}
        title={`选项 ${editingOption ? String.fromCharCode(65 + options.findIndex((opt) => opt.id === editingOption.id)) : ''} 富文本`}
        width={680}
        okText="确定"
        cancelText="取消"
        destroyOnHidden
        onOk={() => {
          if (!editingOption) return;
          const html = optionDraft.trim();
          setOptions((prev) =>
            prev.map((opt) =>
              opt.id === editingOption.id ? { ...opt, text: html === '<p></p>' ? '' : html } : opt,
            ),
          );
          setEditingOption(undefined);
        }}
        onCancel={() => setEditingOption(undefined)}
      >
        <RichTextEditor
          value={optionDraft}
          onChange={setOptionDraft}
          minHeight={160}
          placeholder="输入选项文字，可插入图片、公式和加粗"
          ownerType="repo"
          ownerId={repoId}
          questionId={editing?.id}
        />
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--bp-text-soft)' }}>
          支持在选项里插入图片；保存后按富文本渲染。
        </div>
      </Modal>

      <AiRepoAuditDrawer
        open={auditOpen}
        repoId={repoId}
        totalQuestions={total}
        canApply={canApplyAiAudit}
        onClose={closeAudit}
        onApplied={() => void load()}
      />

      <RepoExportModal target={exportTarget} onClose={() => setExportTarget(null)} />

      <ImportWizard
        open={importOpen}
        target="repo"
        formats={['text', 'word', 'ai']}
        repoName={repoName}
        onClose={() => setImportOpen(false)}
        onSubmit={async ({ preview, format, sourceText, sourceFile }) => {
          if (format === 'ai' || format === 'word') {
            await importRepoQuestions({ repoId, questions: preview.flat });
            message.success('已导入 ' + preview.flat.length + ' 题');
            await load();
            return;
          }
          const form = new FormData();
          form.append('repoId', repoId);
          form.append('kind', sourceFile ? 'word' : 'text');
          if (sourceFile) form.append('file', sourceFile);
          else form.append('text', sourceText ?? '');
          await post<void>('/api/repo/import', form);
          message.success('已导入 ' + preview.stats.total + ' 题');
          await load();
        }}
      />
    </>
  );
}
