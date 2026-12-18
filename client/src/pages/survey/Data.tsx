import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '../../hooks/useIsMobile';
import { App, Button, Card, Drawer, Empty, Popconfirm, Segmented, Select, Space, Spin, Table, Tag } from 'antd';
import { formatScore, isManualGraded } from '../../utils/scoring';
import type { ColumnsType } from 'antd/es/table';
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  RestOutlined,
  RobotOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import BackButton from '../../components/BackButton';
import MobileBatchBar from '../../components/MobileBatchBar';
import LinkAction from '../../components/LinkAction';
import TableScrollRegion from '../../components/TableScrollRegion';
import { get, getWithPagination, post } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import type { Answer, Project } from '../../schema/project';
import { flattenSchema } from '../../schema/flatten';
import type { AnswerValue } from '../../renderer/types';
import { TABLE_COMPONENTS } from '../../components/DataTable';
import AnswerEditorModal from './data/AnswerEditorModal';
import AnswerCards from './data/AnswerCards';
import AnswerMediaCell, { isMediaQuestionType } from './data/AnswerMediaCell';
import TrashDrawer from './data/TrashDrawer';
import GradeDrawer, { type GradableAnswer } from './data/GradeDrawer';
import AiGradeBatchModal from './data/AiGradeBatchModal';
import FilterBar from './data/FilterBar';
import ExportModal from './data/ExportModal';
import UnsubmittedPanel from './data/UnsubmittedPanel';
import {
  INITIAL_FILTERS,
  flattenClassLeaves,
  hasActiveFilter,
  toFilterParams,
  type AnswerFilterParams,
  type ClassNode,
  type ClassOption,
  type FilterState,
} from './data/filters';
import {
  EMPTY,
  answerDurationMs,
  compareText,
  formatAnswer,
  formatDuration,
  isDataQuestion,
  questionHeader,
} from '../../utils/answerFormat';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { listProjectSessions, type ProjectSessionView } from '../../api/project';



/** 批改状态还没进公共 Answer 类型（公共类型在 schema/project.ts，本次不改）， 这里集中一处取值，避免每个用到的地方都写一遍断言 */
function gradeStatusOf(row: Answer): string | undefined {
  return (row as GradableAnswer).gradeStatus;
}

/** 手机端换卡片布局：390px 下横向滚动的表格点不准 */


type EditorState = { mode: 'create' } | { mode: 'edit'; row: Answer };

/** 数据列表 */
export default function SurveyData() {
  const { id = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { modal } = App.useApp();
  const mobile = useIsMobile();




  const classId = searchParams.get('classId') || undefined;

  const sessionId = searchParams.get('sessionId') || undefined;

  const [batchOpen, setBatchOpen] = useState(false);

  const [project, setProject] = useState<Project>();
  const scoringEnabled =
    project?.mode === 'exam' ? project.setting?.examSetting?.scoringEnabled !== false : project?.setting?.examSetting?.scoringEnabled === true;
  const [rows, setRows] = useState<Answer[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<string[]>([]);

  /** 过滤条件（classId 不在里面，走 URL） */
  const [filters, setFilters] = useState<FilterState>(() => {

    const preset = searchParams.get('gradeStatus');
    return preset === 'pending' || preset === 'graded' || preset === 'ai'
      ? { ...INITIAL_FILTERS, gradeStatus: preset }
      : INITIAL_FILTERS;
  });

  const [nameInput, setNameInput] = useState('');
  const [nameQuery, setNameQuery] = useState('');

  const [timeOnServer, setTimeOnServer] = useState(true);

  const brokenTimeRange = useRef('');
  const degradedWarned = useRef(false);


  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);

  const [sessions, setSessions] = useState<ProjectSessionView[]>([]);

  const [detail, setDetail] = useState<Answer>();

  /** 关闭详情抽屉：除了清状态，**必须把 URL 里的 answerId 一起去掉** */
  const closeDetail = useCallback(() => {
    setDetail(undefined);
    if (searchParams.get('answerId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('answerId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);





  useEffect(() => {
    const answerId = searchParams.get('answerId');
    if (!answerId || detail?.id === answerId) return;
    const row = rows.find((item) => item.id === answerId);
    if (row) {
      setDetail(row);
      return;
    }
    let alive = true;
    get<Answer>('/api/answer', { id: answerId })
      .then((item) => {
        if (alive && item) setDetail(item);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [searchParams, rows, detail]);

  const [grading, setGrading] = useState<string>();
  const [editor, setEditor] = useState<EditorState>();
  const [submitting, setSubmitting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);


  const [authorities, setAuthorities] = useState<string[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<{
    filters: AnswerFilterParams;
    count: number;
    ids: string[];
    sessionLabel?: string;
  }>();

  const sessionLabel = useMemo(() => {
    if (!sessionId) return undefined;
    const found = sessions.find((item) => item.id === sessionId);
    if (!found) return undefined;
    return found.name || (found.isDefault ? '默认场次' : '') || undefined;
  }, [sessions, sessionId]);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);


  const canExport = can(authorities, PERMISSION_CODES.answerExport);
  const canCreate = can(authorities, PERMISSION_CODES.answerCreate);
  const canUpdate = can(authorities, PERMISSION_CODES.answerUpdate);
  const canDelete = can(authorities, PERMISSION_CODES.answerDelete);



  const canUpload = can(authorities, PERMISSION_CODES.answerUpload);
  const canRestore = can(authorities, PERMISSION_CODES.answerRestore);

  const canGrade = can(authorities, PERMISSION_CODES.answerGrade);

  const canOpenTrash = canRestore || canDelete;

  const canUseAi = can(authorities, PERMISSION_CODES.aiUse);
  const canBatchGrade = canGrade && canUseAi;



  useEffect(() => {
    if (canBatchGrade && searchParams.get('ai') === 'grade') setBatchOpen(true);
  }, [canBatchGrade, searchParams]);

  /** 关掉批量批改弹窗：顺手把 ?ai= 抹掉 */
  const closeBatch = useCallback(() => {
    setBatchOpen(false);
    if (searchParams.get('ai') === 'grade') {
      const next = new URLSearchParams(searchParams);
      next.delete('ai');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  /* ------ 过滤条件 ------ */

  /** 选班级只改 URL，不另存一份 state：报表页带着 ?classId= 跳过来时不用做「同步」这件事， */
  const setClassFilter = useCallback(
    (next?: string) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next) params.set('classId', next);
          else params.delete('classId');
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setSessionFilter = useCallback(
    (next?: string) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next) params.set('sessionId', next);
          else params.delete('sessionId');
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const patchFilters = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);


  const resetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setNameInput('');
    setNameQuery('');
    setClassFilter(undefined);
    setSessionFilter(undefined);
  }, [setClassFilter, setSessionFilter]);


  useEffect(() => {
    const timer = window.setTimeout(() => setNameQuery(nameInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [nameInput]);


  useEffect(() => {
    let alive = true;
    void get<ClassNode[]>('/api/teaching/classes/tree')
      .then((list) => {
        if (alive) setClassOptions(flattenClassLeaves(Array.isArray(list) ? list : []));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void listProjectSessions(id)
      .then((list) => {
        if (alive) setSessions(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id]);

  /** URL 里的班级不在候选里（换班 / 权限变了 / 树没拉到）：补一项出来，别让人看不到当前筛的是哪个班 */
  const classSelectOptions = useMemo<ClassOption[]>(() => {
    if (!classId || classOptions.some((item) => item.value === classId)) return classOptions;
    return [{ value: classId, label: `班级 ${classId.slice(0, 8)}`, name: '' }, ...classOptions];
  }, [classOptions, classId]);

  /** 服务端过滤参数：列表、Excel、PDF 三处共用同一份口径（见 data/filters.ts） */
  const filterParams = useMemo<AnswerFilterParams>(
    () => toFilterParams(filters, classId, nameQuery, sessionId),
    [filters, classId, nameQuery, sessionId],
  );


  const rangeKey = `${filterParams.startTime ?? ''}|${filterParams.endTime ?? ''}`;
  const hasTimeFilter = Boolean(filterParams.startTime || filterParams.endTime);

  /** 取一份答卷列表（服务端分页） */
  const [total, setTotal] = useState(0);

  const fetchAnswers = useCallback(
    (withTime: boolean) => {
      const { startTime, endTime, ...rest } = filterParams;
      return getWithPagination<Answer>('/api/answer/list', {
        projectId: id,
        current: page,
        pageSize,
        ...rest,
        sessionId,
        startTime: withTime ? startTime : undefined,
        endTime: withTime ? endTime : undefined,
      });
    },
    [id, page, pageSize, filterParams, sessionId],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {

      void get<Project>('/api/project', { id })
        .then((value) => setProject(value))
        .catch(() => undefined);
      let resData: Answer[] = [];
      let resTotal = 0;

      if (hasTimeFilter && brokenTimeRange.current !== rangeKey) {
        try {
          const res = await fetchAnswers(true);
          resData = res.data;
          resTotal = res.total;
          setTimeOnServer(true);
        } catch (e) {
          const code = (e as { code?: number }).code;
          if (code === 401 || code === 403 || code === -1) throw e;
          brokenTimeRange.current = rangeKey;
          const res = await fetchAnswers(false);
          resData = res.data;
          resTotal = res.total;
          setTimeOnServer(false);
          if (!degradedWarned.current) {
            degradedWarned.current = true;
            message.warning('按交卷时间过滤暂时只在当前页生效（后端未接受该参数），翻页后需重新查看');
          }
        }
      } else {
        const res = await fetchAnswers(false);
        resData = res.data;
        resTotal = res.total;
        setTimeOnServer(!hasTimeFilter);
      }
      setRows(resData);
      setTotal(resTotal);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fetchAnswers, hasTimeFilter, rangeKey, id]);

  useEffect(() => {
    void load();
  }, [load]);


  useEffect(() => {
    setPage(1);
    setSelected([]);
  }, [filterParams, sessionId]);


  const survey = project?.survey ?? rows[0]?.survey;

  const questions = useMemo(
    () => (survey ? flattenSchema(survey).filter(isDataQuestion) : []),
    [survey],
  );

  /** 每行每题的单元格文本只算一次，排序和渲染共用 */
  const cells = useMemo(() => {
    const map = new Map<string, Record<string, string>>();
    for (const row of rows) {
      const texts: Record<string, string> = {};
      for (const q of questions) {
        texts[q.id] = formatAnswer(q, (row.answer ?? {})[q.id] as AnswerValue);
      }
      map.set(row.id, texts);
    }
    return map;
  }, [rows, questions]);

  /** 前端只留三道兜底（服务端已经过滤过一遍）： */
  const filtered = useMemo(() => {
    const [from, to] = filters.range ?? [];
    return rows.filter((row) => {
      if (filters.submitStatus === 'submitted' && row.tempSave !== 1) return false;

      if (filters.gradeStatus !== 'all' && filters.gradeStatus !== 'ai' && gradeStatusOf(row) !== filters.gradeStatus) {
        return false;
      }
      if (!timeOnServer && (from || to)) {
        const at = row.createAt ? dayjs(row.createAt) : undefined;
        if (!at?.isValid()) return false;
        if (from && at.isBefore(from.startOf('day'))) return false;
        if (to && at.isAfter(to.endOf('day'))) return false;
      }
      return true;
    });
  }, [rows, filters.submitStatus, filters.gradeStatus, filters.range, timeOnServer]);

  /** 顶部提示用：当前拉取范围内有多少份匿名答卷（不随日期/姓名筛选变化） */
  const anonymousCount = useMemo(() => rows.filter((row) => row.isAnonymous).length, [rows]);


  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pageRows = mobile ? filtered : [];


  const unsubmittedMode = filters.submitStatus === 'unsubmitted';

  const filtering = hasActiveFilter(filters, classId, nameInput) || Boolean(sessionId);

  const aiEmptyText = '「AI 待复核」只显示已由 AI 预批改、等待人工复核的答卷，可先用「批量 AI 批改」生成';

  const emptyText = rows.length
    ? filters.gradeStatus === 'pending'
      ? '没有待批改的答卷'
      : filters.gradeStatus === 'ai'
        ? aiEmptyText
        : '当前筛选没有匹配的答卷'
    : filtering
      ? filters.gradeStatus === 'ai'
        ? aiEmptyText
        : '当前筛选没有匹配的答卷'
      : canCreate
        ? '还没有答卷，点「添加数据」补录一份'
        : '还没有答卷';

  const columns = useMemo<ColumnsType<Answer>>(() => {
    const fixedColumns: ColumnsType<Answer> = [
      {
        title: '#',
        key: 'index',
        width: 56,
        fixed: 'left',
        align: 'center',
        render: (_: unknown, __: Answer, index: number) => (
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
            {(page - 1) * pageSize + index + 1}
          </span>
        ),
      },
      {
        title: '提交时间',
        dataIndex: 'createAt',
        width: 160,
        sorter: (a: Answer, b: Answer) => (a.createAt ?? '').localeCompare(b.createAt ?? ''),
        render: (v?: string) => <span style={{ fontSize: 12 }}>{v || EMPTY}</span>,
      },
      {
        title: '答题用时',
        key: 'duration',
        width: 118,
        sorter: (a: Answer, b: Answer) =>
          (answerDurationMs(a as never) ?? 0) - (answerDurationMs(b as never) ?? 0),
        render: (_: unknown, row: Answer) => {
          const info = (row.metaInfo as { answerInfo?: { startTime?: number | string; endTime?: number | string } } | undefined)?.answerInfo;
          const ms = answerDurationMs(row as never);
          const rangeText =
            info?.startTime && info?.endTime
              ? `${dayjs(info.startTime).format('YYYY-MM-DD HH:mm:ss')} ～ ${dayjs(info.endTime).format('YYYY-MM-DD HH:mm:ss')}`
              : '';
          return (
            <span title={rangeText} style={{ fontSize: 12 }}>
              {formatDuration(ms)}
            </span>
          );
        },
      },
      {
        title: '答卷人',
        dataIndex: 'createByName',
        width: 110,

        fixed: 'left',
        sorter: (a: Answer, b: Answer) =>
          (a.answererName ?? a.createByName ?? a.createBy ?? '').localeCompare(
            b.answererName ?? b.createByName ?? b.createBy ?? '',
            'zh-Hans-CN',
          ),
        render: (v: string | undefined, row: Answer) => {
          const typed = (row.answererName ?? '').trim();
          return (
            <span style={{ fontSize: 12 }}>
              {typed || (!row.isAnonymous && (v || row.createBy?.slice(0, 8))) || '匿名'}
              {row.isAnonymous && typed && (
                <Tag color="default" style={{ marginInlineStart: 6 }}>
                  匿名
                </Tag>
              )}
            </span>
          );
        },
      },
      {
        title: '状态',
        dataIndex: 'tempSave',
        width: 132,
        render: (v: number | undefined, row: Answer) => (
          <Space size={4}>
            {v === 1 ? <Tag color="success">已提交</Tag> : <Tag color="warning">暂存</Tag>}
            {gradeStatusOf(row) === 'pending' && <Tag color="processing">待批改</Tag>}
            {gradeStatusOf(row) === 'graded' && <Tag color="cyan">已批改</Tag>}
            {(row as { aiGraded?: boolean }).aiGraded && <Tag color="purple">AI 待复核</Tag>}
          </Space>
        ),
      },
      ...(scoringEnabled
        ? [
            {
              title: '得分',
              dataIndex: 'examScore',
              width: 76,
              sorter: (a: Answer, b: Answer) => (a.examScore ?? 0) - (b.examScore ?? 0),
              render: (v?: number) =>
                typeof v === 'number' ? (
                  <span style={{ color: 'var(--bp-orange)' }}>{v}</span>
                ) : (
                  <span style={{ color: 'var(--bp-text-soft)' }}>{EMPTY}</span>
                ),
            },
          ]
        : []),
    ];

    const questionColumns: ColumnsType<Answer> = questions.map((q) => ({
      title: questionHeader(q),
      key: q.id,
      ellipsis: true,
      width: Math.min(320, Math.max(140, (q.title?.length ?? 0) * 14 + 48)),
      sorter: (a: Answer, b: Answer) =>
        compareText(cells.get(a.id)?.[q.id] ?? EMPTY, cells.get(b.id)?.[q.id] ?? EMPTY),
      render: (_: unknown, row: Answer) => {
        if (isMediaQuestionType(q.type)) {
          return <AnswerMediaCell type={q.type} value={(row.answer ?? {})[q.id] as AnswerValue} compact />;
        }
        const text = cells.get(row.id)?.[q.id] ?? EMPTY;
        return (
          <span style={{ fontSize: 12, color: text === EMPTY ? 'var(--bp-text-soft)' : undefined }}>
            {text}
          </span>
        );
      },
    }));

    const opsColumn: ColumnsType<Answer> = [
      {
        title: '',
        key: 'ops',
        width: canGrade ? 108 : 64,
        fixed: 'right',
        render: (_: unknown, row: Answer) => (
          <Space size={8}>

            {canGrade && gradeStatusOf(row) && gradeStatusOf(row) !== 'none' && (
              <LinkAction onClick={() => setGrading(row.id)}>
                {gradeStatusOf(row) === 'pending' ? '批改' : '复核'}
              </LinkAction>
            )}
            <LinkAction onClick={() => setDetail(row)}>详情</LinkAction>
          </Space>
        ),
      },
    ];

    return [...fixedColumns, ...questionColumns, ...opsColumn];
  }, [questions, cells, page, pageSize, scoringEnabled, canGrade]);

  const submitAnswer = async (values: Record<string, AnswerValue>) => {
    if (!editor) return;
    setSubmitting(true);
    try {
      await post(editor.mode === 'edit' ? '/api/answer/update' : '/api/answer/create', {
        id: editor.mode === 'edit' ? editor.row.id : undefined,
        projectId: id,
        answer: values,
        survey,
        tempSave: 1,
      });
      message.success(editor.mode === 'edit' ? '已保存' : '已补录 1 份');
      setEditor(undefined);
      setSelected([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const editSelected = () => {
    const row = rows.find((r) => r.id === selected[0]);
    if (!row) {
      message.warning('先选择一行再编辑');
      return;
    }
    setEditor({ mode: 'edit', row });
  };

  /** 批量删：桌面端用勾选，手机端用卡片上的「删除」单条删 */
  const removeRows = (ids: string[]) => {
    if (ids.length === 0) return;
    modal.confirm({
      title: `删除 ${ids.length} 份答卷？`,
      content: '删除后进回收站，可以恢复。',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await post('/api/answer/delete', { ids });
          message.success(`已移入回收站 ${ids.length} 份`);
          setSelected((prev) => prev.filter((x) => !ids.includes(x)));
          setPage(1);
          await load();
        } catch (e) {
          message.error((e as Error).message);
        }
      },
    });
  };

  const removeSelected = () => removeRows(selected);

  /** 导出弹窗自己管密码/令牌/进度（见 data/ExportModal），这里只负责开；范围在打开时快照，避免后台筛选/自动填充把范围改掉 */
  const openExport = () => {
    // 仅在后端未接受时间范围参数而降级为前端过滤时回退到 filtered.length；正常服务端分页一律使用 total
    const exportCount = !timeOnServer && hasTimeFilter ? filtered.length : total;
    setExportScope({ filters: filterParams, count: exportCount, ids: selected, sessionLabel });
    setExportOpen(true);
  };

  /** 切到分析页时带上当前班级：老师看的就是同一个班，过去不该再选一次 */
  const goReport = () => {
    const params = new URLSearchParams();
    if (classId) {
      params.set('classId', classId);
      const current = classSelectOptions.find((item) => item.value === classId);
      if (current?.name) params.set('className', current.name);
    }
    const query = params.toString();
    navigate(`/survey/${id}/report${query ? `?${query}` : ''}`);
  };

  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('projectId', id);
      await post('/api/answer/upload', form);
      message.success('导入完成');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const detailQuestions = useMemo(() => {


    const schema = detail?.survey ?? project?.survey;
    return schema ? flattenSchema(schema).filter(isDataQuestion) : [];
  }, [detail, project]);

  /** 逐题得分：examInfo 是弱类型（Record），这里收窄一次给详情抽屉用 */
  const detailScores = useMemo(
    () => (detail?.examInfo as { questionScore?: Record<string, number> } | undefined)?.questionScore ?? {},
    [detail],
  );

  const deleteButton = canDelete ? (
    <Button danger icon={<DeleteOutlined />} disabled={selected.length === 0} onClick={removeSelected}>
      删除数据
    </Button>
  ) : null;

  return (
    <div>
      <style>{`
        /* 表格单元格是透明的（主题 colorBgContainer: transparent），固定列横向滚动时会透出下层内容，这里补底色。
           底色走主题变量，不能再写死暗色蓝图的值：亮色主题下 #263f62 会变成深蓝底 + 深灰字，几乎看不清。 */
        .sk-data-grid .ant-table-thead > tr > th {
          background: var(--bp-panel-strong) !important;
          color: var(--bp-text-soft) !important;
        }
        .sk-data-grid .ant-table-thead > tr > .ant-table-cell-fix-left,
        .sk-data-grid .ant-table-thead > tr > .ant-table-cell-fix-right {
          background: var(--bp-panel-strong) !important;
          color: var(--bp-text-soft) !important;
        }
        .sk-data-grid .ant-table-tbody > tr > .ant-table-cell-fix-left,
        .sk-data-grid .ant-table-tbody > tr > .ant-table-cell-fix-right { background: var(--bp-panel); }
        .sk-data-grid .ant-table-tbody > tr:hover > .ant-table-cell-fix-left,
        .sk-data-grid .ant-table-tbody > tr:hover > .ant-table-cell-fix-right { background: var(--bp-blue-weak); }
        .sk-data-grid .ant-table-tbody > tr.ant-table-row-selected > .ant-table-cell-fix-left,
        .sk-data-grid .ant-table-tbody > tr.ant-table-row-selected > .ant-table-cell-fix-right {
          background: var(--bp-option-hover);
        }
        /* 手机上工具条按钮要够 36px 才好点 */
        .sk-data-toolbar-mobile .ant-btn { height: 36px; }
      `}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <BackButton label="返回" fallback={'/survey/' + id} style={{ paddingLeft: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
            DATA / 数据与分析
          </div>
          <div
            className="bp-title"
            style={{ fontSize: 16, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {project?.name || id} · 共 {total} 份
            {anonymousCount > 0
              ? total > rows.length
                ? `（本页含匿名 ${anonymousCount} 份）`
                : `（含匿名 ${anonymousCount} 份）`
              : ''}
            {!unsubmittedMode && !timeOnServer && hasTimeFilter && filtered.length !== rows.length
              ? ` · 本页筛选后 ${filtered.length} 份`
              : ''}
          </div>
        </div>
        <div style={{ flex: 1 }} />

        <Segmented
          value="data"
          options={[
            { label: '数据', value: 'data' },
            { label: '分析', value: 'report' },
          ]}
          onChange={(value) => {
            if (value === 'report') goReport();
          }}
        />


        {canBatchGrade && !unsubmittedMode ? (
          <Button
            icon={<RobotOutlined />}
            disabled={rows.length === 0}
            title={rows.length === 0 ? '还没有答卷，没有可批改的内容' : undefined}
            onClick={() => setBatchOpen(true)}
          >
            批量 AI 批改
          </Button>
        ) : null}
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
          刷新
        </Button>
      </div>

      <Card className="bp-corners bp-card">

        {(sessions.length > 0 || Boolean(sessionId)) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>场次</span>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="全部场次"
              value={sessionId}
              onChange={(next?: string) => setSessionFilter(next || undefined)}
              options={sessions.map((item) => ({
                value: item.id,
                label: item.isDefault ? (item.name || '默认场次') + '（默认）' : item.name || item.id.slice(0, 8),
              }))}
              style={{ width: mobile ? '100%' : 210 }}
            />
          </div>
        )}

        <FilterBar
          mobile={mobile}
          classOptions={classSelectOptions}
          classId={classId}
          onClassChange={setClassFilter}
          value={filters}
          onPatch={patchFilters}
          nameValue={nameInput}
          onNameChange={setNameInput}
          onReset={resetFilters}
          resetVisible={filtering}
        />

        <div
          className={mobile ? 'sk-data-toolbar-mobile' : undefined}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}
        >
          {canCreate && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditor({ mode: 'create' })}>
              添加数据
            </Button>
          )}

          {!mobile && canUpdate && !unsubmittedMode && (
            <Button icon={<EditOutlined />} disabled={selected.length !== 1} onClick={editSelected}>
              编辑数据
            </Button>
          )}
          {!mobile && !unsubmittedMode && deleteButton}
          {canUpload && (
            <Button icon={<UploadOutlined />} loading={importing} onClick={() => fileRef.current?.click()}>
              导入数据
            </Button>
          )}
          {canExport && !unsubmittedMode && (
            <Button icon={<DownloadOutlined />} disabled={filtered.length === 0} onClick={openExport}>
              导出数据
            </Button>
          )}
          {canOpenTrash && (
            <Button icon={<RestOutlined />} onClick={() => setTrashOpen(true)}>
              回收站
            </Button>
          )}
          {mobile && !unsubmittedMode && deleteButton}
          {!mobile && <div style={{ flex: 1 }} />}
        </div>

        {!mobile && !unsubmittedMode && selected.length > 0 && (
          <div style={{ fontSize: 11, color: 'var(--bp-orange)', marginBottom: 8 }}>
            已选中 {selected.length} 条
          </div>
        )}

        {unsubmittedMode ? (
          <UnsubmittedPanel projectId={id} classId={classId} mobile={mobile} />
        ) : mobile ? (
          <>
            <Spin spinning={loading}>
              {pageRows.length === 0 ? (
                <Empty description={emptyText} image={Empty.PRESENTED_IMAGE_SIMPLE} />
              ) : (
                <AnswerCards
                  rows={pageRows}
                  questions={questions}
                  cells={cells}
                  selected={selected}
                  onSelect={setSelected}
                  onDetail={setDetail}
                  onEdit={(row) => setEditor({ mode: 'edit', row })}
                  onDelete={(row) => removeRows([row.id])}
                  onGrade={(row) => setGrading(row.id)}
                  gradeStatusOf={gradeStatusOf}
                  canEdit={canUpdate}
                  canDelete={canDelete}
                  canGrade={canGrade}
                />
              )}
            </Spin>
            {total > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <Button
                  style={{ height: 36 }}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </Button>
                <div style={{ flex: 1, textAlign: 'center', fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  第 {Math.min(page, pageCount)} / {pageCount} 页 · 共 {total} 条
                </div>
                <Button
                  style={{ height: 36 }}
                  disabled={page >= pageCount}
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                >
                  下一页
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="sk-data-grid">
            <TableScrollRegion label="答卷列表（可横向滚动）">
            <Table<Answer>
              rowKey="id"
              size="small"
              loading={loading}
              dataSource={filtered}
              columns={columns}
              components={TABLE_COMPONENTS}

              scroll={{ x: 'max-content', y: 'max(240px, calc(100vh - 360px))' }}
              rowSelection={{
                selectedRowKeys: selected,
                preserveSelectedRowKeys: true,
                onChange: (keys) => setSelected(keys as string[]),
              }}
              locale={{ emptyText: <Empty description={emptyText} image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
              pagination={{
                current: page,
                pageSize,
                total,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                showTotal: (t) => `共 ${t} 条`,


                style: mobile ? { paddingBottom: 56 } : undefined,
                onChange: (p, ps) => {
                  setPage(p);
                  setPageSize(ps);
                },
              }}
            />
            </TableScrollRegion>
          </div>
        )}
      </Card>

      {canUpload && (
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importFile(file);
          }}
        />
      )}

      <AnswerEditorModal
        open={Boolean(editor)}
        mode={editor?.mode ?? 'create'}
        survey={survey}
        initial={editor?.mode === 'edit' ? editor.row.answer : undefined}
        submitting={submitting}
        onCancel={() => setEditor(undefined)}
        onSubmit={(values) => void submitAnswer(values)}
      />

      <TrashDrawer
        open={trashOpen}
        projectId={id}
        onClose={() => setTrashOpen(false)}
        onChanged={() => void load()}
      />


      <ExportModal
        open={exportOpen}
        projectId={id}
        projectName={project?.name}
        sessionLabel={exportScope?.sessionLabel}
        filters={exportScope?.filters ?? filterParams}
        filteredCount={exportScope?.count ?? total}
        selectedIds={exportScope?.ids ?? selected}
        onClose={() => {
          setExportOpen(false);
          setExportScope(undefined);
        }}
      />


      <AiGradeBatchModal
        open={batchOpen}
        projectId={id}
        classId={classId}
        onClose={closeBatch}
        onChanged={() => void load()}
        onReview={(answerId) => setGrading(answerId)}
      />

      {mobile && !unsubmittedMode && (
        <MobileBatchBar
          allIds={filtered.map((row) => row.id)}
          selected={selected}
          onChange={setSelected}
          unit="条"
          actions={
            <>
              {canExport && (
                <Button size="small" onClick={openExport}>
                  导出勾选
                </Button>
              )}
              {canDelete && (
                <Popconfirm
                  title={`删除选中的 ${selected.length} 份答卷？`}
                  description="可在回收站恢复（有权限时）。"
                  okText="删除"
                  cancelText="取消"
                  onConfirm={removeSelected}
                >
                  <Button danger size="small">
                    删除
                  </Button>
                </Popconfirm>
              )}
            </>
          }
        />
      )}

      <GradeDrawer
        open={Boolean(grading)}
        answerId={grading}
        queueIds={filtered
          .filter((r) => {
            const gs = gradeStatusOf(r);
            return Boolean(gs && gs !== 'none');
          })
          .map((r) => r.id)}
        onSelectAnswer={setGrading}
        onClose={() => setGrading(undefined)}
        onChanged={() => void load()}
      />

      <Drawer
        title="答卷详情"
        placement="right"
        size="min(520px, 100vw)"
        open={Boolean(detail)}
        onClose={closeDetail}
      >
        {detail && (
          <Space orientation="vertical" size={14} style={{ width: '100%' }}>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              提交时间 {detail.createAt || EMPTY}
              {answerDurationMs(detail as never) ? ` · 用时 ${formatDuration(answerDurationMs(detail as never))}` : ''}
              {detail.answererName || detail.createByName ? ` · ${detail.answererName || detail.createByName}` : ''}
              {scoringEnabled && typeof detail.examScore === 'number'
                ? ` · 得分 ${detail.examScore}`
                : ''}
            </div>
            {(() => {
              const meta = detail.metaInfo as { switchScreenTimes?: number; switchScreenAt?: number[] } | undefined;
              const times = meta?.switchScreenTimes ?? 0;
              if (!(times > 0)) return null;
              const atList = Array.isArray(meta?.switchScreenAt) ? meta.switchScreenAt : [];
              return (
                <div style={{ fontSize: 12, color: 'var(--bp-orange)' }}>
                  切屏 {times} 次
                  {atList.length > 0
                    ? `（${atList.map((ts) => dayjs(ts).format('HH:mm:ss')).join('、')}）`
                    : ''}
                </div>
              );
            })()}
            <hr className="bp-dim" style={{ margin: 0 }} />
            {detailQuestions.map((q, i) => {
              const got = detailScores[q.id];
              const max = q.schema.attribute?.examScore;
              const manual = isManualGraded(q.schema.attribute);

              const verdict =
                manual && typeof got !== 'number'
                  ? { text: '待批改', color: 'processing' as const }
                  : typeof got !== 'number'
                    ? { text: '未判分', color: 'default' as const }
                    : typeof max === 'number' && max > 0
                      ? got >= max
                        ? { text: `正确 ${formatScore(got)}/${formatScore(max)}`, color: 'success' as const }
                        : got > 0
                          ? { text: `部分得分 ${formatScore(got)}/${formatScore(max)}`, color: 'warning' as const }
                          : { text: `错误 0/${formatScore(max)}`, color: 'error' as const }
                      : { text: `得分 ${formatScore(got)}`, color: 'default' as const };
              return (
                <div key={q.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12, marginBottom: 4 }}>
                    <span className="bp-tag">{q.number ?? i + 1}</span>
                    <span style={{ flex: '1 1 auto', minWidth: 0 }}>{q.title || q.type}</span>
                    <Tag color={verdict.color} style={{ marginInlineEnd: 0, fontSize: 10 }}>
                      {verdict.text}
                    </Tag>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--bp-text)', paddingLeft: 2 }}>
                    {isMediaQuestionType(q.type) ? (
                      <AnswerMediaCell type={q.type} value={(detail.answer ?? {})[q.id] as AnswerValue} />
                    ) : (
                      formatAnswer(q, (detail.answer ?? {})[q.id] as AnswerValue)
                    )}
                  </div>
                </div>
              );
            })}
            {detailQuestions.length === 0 && <Empty description="这份答卷没有可展示的题目" />}
          </Space>
        )}
      </Drawer>
    </div>
  );
}
